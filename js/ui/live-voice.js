// Paused with the microphone on: what you are singing right now (You, a key on the keyboard, a dot at the playhead).
import { S, $ } from '../state.js';
import { micPitch } from '../mic.js';
import { noteName } from '../lib/pitch.js';
import { micRef } from './player.js';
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
  if (S.playing) return; // the player writes the note now
  showNote('–');
  draw();
}
function listen() {
  const you = micPitch(micRef(null));
  S.live = you;
  if (!isNaN(you)) S.micLast = { m: you, at: performance.now() };
  const key = (isNaN(you) ? 'x' : Math.round(you * 20)) + '|' + S.pos.toFixed(2) + '|' + S.win; // steps of 5 cents
  if (key === shown) return;
  shown = key;
  showNote(isNaN(you) ? '–' : noteName(Math.round(you)));
  draw();
}
function showNote(you) {
  $('#rYou').textContent = you;
}
