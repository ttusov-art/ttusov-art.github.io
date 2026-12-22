// The playthrough: chosen bookmarks one after another, from any song, each looped a number of times, with a pause in between.
// Or round and round (o.round, 3.2.46): chosen in the Bookmarks menu, each once, after the last the first again until Stop.
// S.prac = the one that is running: { items: [{ bm, s: song, rep }], i: which one, k: repeats done, gap, listId, round, busy: opening one }
import { S, $ } from '../state.js';
import { openLibSong } from './open-song.js';
import { changeBookmark, endOf, forgetProgress, isHere, practiceTime, repeatTime, saveProgress } from '../bookmarks.js';
import { esc, fmtDur, fmtT } from '../lib/format.js';
import { setStatus } from './messages.js';
import { play, stop, updateTime } from './player.js';
import { loopStart } from './loop.js';
import { keepRate } from './speed.js';
import { draw } from './graph.js';
import { leaveEditor } from './edits.js';
import { checkupEnd } from './checkup.js';
import { setPracticeLoop } from './bookmarks.js';
import { closeSheet } from './sheet.js';

// o: { gap: pause in s, listId: to continue it another day, from: which one first, round: after the last comes the first again }
export async function startPractice(items, o = {}) {
  if (!(await leaveEditor('practising'))) return;
  checkupEnd();
  if (!$('#sheetView').hidden) closeSheet(); // started from the lyrics sheet: Next and Stop are on the main screen
  S.prac = { items, i: -1, k: 0, t0: Date.now(), busy: false, gap: o.gap || 0, listId: o.listId || null, round: !!o.round };
  $('#pracStop').textContent = o.round ? 'Stop' : 'Stop practice';
  $('#pracBar').hidden = false;
  await goTo(o.from || 0);
}
async function goTo(i) {
  const P = S.prac;
  if (!P) return;
  clearTimeout(P.timer);
  if (i >= P.items.length) {
    if (!P.round) {
      stopPractice(false);
      return;
    }
    i = 0;
  }
  P.i = i;
  P.k = 0;
  P.busy = true;
  if (!P.moving) P.rate = S.rate || 1; // opening a song sets the speed back, but the one you chose stays
  if (S.playing) stop();
  if (P.listId)
    saveProgress({ listId: P.listId, ids: P.items.map((x) => x.bm.id), reps: P.items.map((x) => x.rep), i });
  if (P.moving) return; // a song is still opening: the loop below goes on to this one afterwards
  P.moving = true;
  let ready;
  do {
    i = P.i;
    ready = await prepare(P, P.items[i]);
  } while (S.prac === P && P.i !== i);
  P.moving = false;
  if (S.prac !== P) return;
  P.busy = false;
  if (!ready) {
    if (P.round) stopPractice(true); // going round with a song that does not open would never end
    else goTo(i + 1);
    return;
  }
  S.pos = loopStart();
  updateTime();
  draw();
  paintPractice();
  play();
}
// opens the song, sets the loop and gets the speed ready; false = the song could not be opened
async function prepare(P, { bm, s }) {
  const rate = P.rate;
  if (!isHere(bm)) {
    paintPractice('Opening ' + s.name + '…');
    if (!(await openLibSong(s.id))) return false;
    if (S.prac !== P) return false;
  }
  setPracticeLoop(bm.a, Math.min(S.dur, endOf(bm))); // before the speed: then only the loop is slowed down, not the whole song
  await keepRate(rate);
  return true;
}
// the loop comes round again (player.js): true = the repeats are done, and the next bookmark takes over
export function practiceLoopDone() {
  const P = S.prac;
  if (!P || P.busy) return false;
  P.k++;
  if (P.k < P.items[P.i].rep) {
    paintPractice();
    return false;
  }
  stop();
  const next = P.items[P.i + 1];
  if (next && P.gap > 0) breathe(P, next, P.gap);
  else P.timer = setTimeout(() => goTo(P.i + 1), 300);
  return true;
}
function breathe(P, next, left) {
  if (S.prac !== P) return;
  if (left <= 0) {
    goTo(P.i + 1);
    return;
  }
  paintPractice('Breathe… next: ★ ' + next.bm.name + ' in ' + left + ' s');
  P.timer = setTimeout(() => breathe(P, next, left - 1), 1000);
}
function paintPractice(msg) {
  const P = S.prac,
    { bm, s, rep } = P.items[P.i],
    rest = P.items.slice(P.i + 1),
    left = repeatTime(bm, Math.max(0, rep - P.k)) + practiceTime(rest, P.gap) + (rest.length ? P.gap : 0);
  $('#pracInfo').innerHTML = msg
    ? esc(msg)
    : P.round
      ? `<b>Playing ${P.i + 1} of ${P.items.length}</b>: ★ ${esc(bm.name)} · goes round until Stop`
      : `<b>Practising ${P.i + 1} of ${P.items.length}</b>: ${esc(s.name)} · ★ ${esc(bm.name)} · repeat ${Math.min(P.k + 1, rep)} of ${rep} · about ${fmtDur(left)} left`;
  $('#pracPrev').disabled = P.i === 0 && !P.round;
  $('#pracNext').textContent = rest.length || P.round ? 'Next ⏭' : 'Finish ⏭';
}
export function stopPractice(quiet) {
  const P = S.prac;
  if (!P) return;
  const n = P.items.length,
    done = !P.round && P.i >= n - 1 && P.k >= P.items[n - 1].rep - 1;
  S.prac = null;
  clearTimeout(P.timer);
  if (S.playing) stop();
  $('#pracBar').hidden = true;
  $('#pracSave').hidden = true;
  if (P.listId && done) forgetProgress();
  if (quiet) return;
  const took = fmtDur((Date.now() - P.t0) / 1000);
  setStatus(done ? `Practice done: ${n} bookmark${n > 1 ? 's' : ''} in ${took}. Well sung!` : P.round ? 'Stopped.' : 'Practice stopped.');
}

// ----- you stretch or move the loop while practising: offer to keep it in the bookmark for next time -----
const loopKey = () => S.loop.a.toFixed(2) + '-' + S.loop.b.toFixed(2);
export function offerLoop() {
  const P = S.prac,
    it = P && P.items[P.i],
    { a, b } = S.loop;
  const moved =
    it &&
    !P.busy &&
    a != null &&
    b != null &&
    (Math.abs(a - it.bm.a) > 0.05 || Math.abs(b - Math.min(S.dur, endOf(it.bm))) > 0.05);
  $('#pracSave').hidden = !moved || P.refused === loopKey();
  if ($('#pracSave').hidden) return;
  const { name } = it.bm;
  $('#pracSaveT').textContent =
    `Loop changed to ${fmtT(a)}–${fmtT(b)} (was ${fmtT(it.bm.a)}–${fmtT(endOf(it.bm))}). Keep it for next time?`;
  $('#pracSaveYes').textContent = 'Save to ★ ' + (name.length > 22 ? name.slice(0, 21) + '…' : name);
}
function keepLoop() {
  const P = S.prac,
    it = P && P.items[P.i];
  if (!it) return;
  const a = Math.round(S.loop.a * 100) / 100,
    b = Math.round(S.loop.b * 100) / 100;
  const move = (bm) => {
    bm.a = a;
    bm.b = b;
    delete bm.pe;
  };
  changeBookmark(it.bm.id, move);
  move(it.bm);
  offerLoop();
  paintPractice();
  setStatus('★ ' + it.bm.name + ' now loops ' + fmtT(a) + '–' + fmtT(b) + '.');
}
export function initPractice() {
  $('#pracNext').addEventListener('click', () => {
    const P = S.prac;
    if (!P) return;
    if (P.round || P.i < P.items.length - 1) goTo(P.i + 1);
    else {
      P.k = P.items[P.i].rep;
      stopPractice(false);
    }
  });
  $('#pracPrev').addEventListener('click', () => {
    const P = S.prac;
    if (P && P.i > 0) goTo(P.i - 1);
    else if (P && P.round) goTo(P.items.length - 1);
  });
  $('#pracStop').addEventListener('click', () => stopPractice(false));
  $('#pracSaveYes').addEventListener('click', keepLoop);
  $('#pracSaveNo').addEventListener('click', () => {
    if (!S.prac) return;
    S.prac.refused = loopKey();
    offerLoop();
  });
}
