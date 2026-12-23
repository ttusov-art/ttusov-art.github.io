// A phone held sideways (3.10.0, Tõnis's idea; the Editor since 3.13.0): the notes fall onto a piano at the bottom, the header
// stands on the left, the play buttons and the tabs on the right (css/fall.css, body.fall). The new-song wizard keeps the usual page.
// This file only decides when, and tells the graph which way it lies (lane-box.js).
import { S } from '../state.js';
import { readText } from '../prefs.js';
import { UPRIGHT, lane } from './lane-box.js';
import { draw, setWin, size, winKey } from './graph.js';
import { closeJumpMenu } from './jump-menu.js';
import { closePracMenu } from './practise-menu.js';
import { closeSoundPop } from './sound-pop.js';
import { spdOpen } from './speed.js';

// a touch screen, wider than high, and as low as a phone: a tablet or a laptop has room for the usual page
const sideways = matchMedia('(pointer:coarse) and (orientation:landscape) and (max-height:500px)');
const FALL_WIN = 5; // seconds on screen at first; pinch to change it, remembered apart from the upright zoom

const wanted = () => sideways.matches && !document.body.classList.contains('wizard');

// called when the phone is turned, and when the tab or the wizard changes
let ready = false; // the graph is set up after the tabs
export function paintFall() {
  const on = wanted();
  if (!ready) return;
  if (on === lane.falls) {
    if (!on) return;
    size(); // between the Editor and the other tabs only the playhead moves
    draw();
    return;
  }
  closeJumpMenu();
  closePracMenu();
  closeSoundPop();
  spdOpen(false);
  document.body.classList.toggle('fall', on);
  Object.assign(lane, on ? { falls: true } : UPRIGHT); // the room for the keys and the playhead's place follow the height: size() sets them
  const saved = +readText(winKey()),
    win = saved >= 0.5 && saved <= 30 ? saved : on ? FALL_WIN : 8;
  window.scrollTo(0, 0);
  size();
  if (S.study) {
    S.studyWin = win; // an open take keeps its own zoom; this one comes back when it closes
    draw();
  } else setWin(win, false);
}

export function initFallView() {
  ready = true;
  sideways.addEventListener('change', paintFall);
  paintFall();
}
