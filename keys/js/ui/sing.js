// Sing: the key you sing lights up, a dot shows how high or low you are, and the piano follows your voice.
import { settings, set, live, WHITES } from '../state.js';
import { openMic, closeMic, hear } from '../mic.js';
import { createTracker, followTo } from '../lib/sung.js';
import { soundingNotes } from '../play.js';
import { paintVoice, glide } from './keyboard.js';

const FOLLOW_MS = 250;   // a note outside the screen must last this long before the piano moves

const $ = s => document.querySelector(s);
let say = () => {};      // shows a short message
let on = false;          // switched on, also while the browser still asks
let frame = 0;

const WHY = {
  NotAllowedError: 'Keys may not use the microphone. Allow it in the browser’s site settings, then tap Sing again.',
  NotFoundError: 'No microphone found. Connect one, then tap Sing again.',
  NotReadableError: 'Another app is using the microphone. Close that app, then tap Sing again.',
  NotSupportedError: 'This browser can’t use the microphone here. Open Keys in Chrome, Edge or Safari.',
};

export function initSing(status) {
  say = status;
  $('#singBtn').addEventListener('click', () => toggleSing());
  // leaving the app closes the microphone
  document.addEventListener('visibilitychange', () => { if (document.hidden && on) toggleSing(false); });
}

export async function toggleSing(want = !on) {
  if (want === on) return;
  on = want;
  paintButton();
  if (!on) { stop(); say(''); return; }
  say('Allow the microphone to sing a note.');
  try {
    if (!await openMic(() => { toggleSing(false); say('The microphone was switched off. Tap Sing to start again.', 5000); })) return;
  } catch (e) {
    if (!on) return;       // switched off while the browser asked
    on = false;
    paintButton();
    stop();
    say(WHY[e.name] || 'The microphone did not start (' + e.name + '). Tap Sing to try again.', 7000);
    return;
  }
  say('Sing a note: its key lights up.', 4000);
  listen();
}

function paintButton() {
  $('#singBtn').setAttribute('aria-pressed', String(on));
}

function stop() {
  cancelAnimationFrame(frame);
  closeMic();
  paintVoice(null);
}

function listen() {
  const tracker = createTracker();
  let away = null;       // since when you sing the note outside the screen: { note, t }
  const tick = () => {
    frame = requestAnimationFrame(tick);
    const t = performance.now();
    const sung = tracker.feed(hear(tracker.ref(t)), t);
    paintVoice(sung);
    away = follow(sung, away, t);
  };
  cancelAnimationFrame(frame);
  tick();
}

function follow(sung, away, t) {
  // while the piano sounds the keys stay where they are: a finger is on them, or the microphone hears the piano
  if (!sung || live.fingers.size || live.sus.length || soundingNotes().size) return null;
  const w0 = followTo(WHITES, sung.note, settings.w0, settings.view);
  if (w0 === null) return null;
  if (!away || away.note !== sung.note) return { note: sung.note, t };
  if (t - away.t < FOLLOW_MS) return away;
  glide();
  set({ w0 });
  return null;
}
