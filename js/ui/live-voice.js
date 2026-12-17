// Paused with the microphone on: what you are singing right now (You / Off by, a key on the keyboard, a dot at the playhead).
import { S, $ } from '../state.js';
import { micPitch } from '../mic.js';
import { centsDiff, grade, targetAt } from '../target.js';
import { noteName } from '../lib/pitch.js';
import { micRef, targetNoteNear } from './player.js';
import { draw } from './graph.js';

S.live = NaN; // the note you sing, NaN = silence
let shown = null; // what is on the screen, so it is drawn again only when something changes

export function startLiveVoice() {
  requestAnimationFrame(startLiveVoice);
  const on = !S.playing && !!S.mic && !S.review && !S.cal && !document.hidden && !!S.micBuf;
  if (on) listen();
  else if (!isNaN(S.live)) clear();
}
function clear() {
  S.live = NaN;
  shown = null;
  if (S.playing) return; // the player writes the numbers now
  showNumbers('–', '–', '');
  draw();
}
function listen() {
  const you = micPitch(micRef(null));
  S.live = you;
  if (!isNaN(you)) S.micLast = { m: you, at: performance.now() };
  const key = (isNaN(you) ? 'x' : Math.round(you * 20)) + '|' + S.pos.toFixed(2) + '|' + S.win; // steps of 5 cents
  if (key === shown) return;
  shown = key;
  if (isNaN(you)) showNumbers('–', '–', '');
  else {
    const note = noteName(Math.round(you)),
      target = targetHere();
    if (target == null) showNumbers(note, '–', '');
    else {
      const d = Math.round(centsDiff(you, target));
      showNumbers(note, (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d) + ' ¢', 'c-' + grade(d));
    }
  }
  draw();
}
// the target note at the playhead, or the next one coming up
function targetHere() {
  const t = targetAt(S.pos);
  return isNaN(t) ? targetNoteNear(S.pos) : t;
}
function showNumbers(you, cents, cls) {
  $('#rYou').textContent = you;
  $('#rCents').textContent = cents;
  $('#rCents').className = cls;
}
