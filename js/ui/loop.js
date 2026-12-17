// The loop: setting, changing and clearing it, and the line that describes it.
import { offerLoop } from './practice.js';
import { sheetLoopMark } from './sheet-loop.js';
import { paintSongLoop } from './playlist.js';
import { loopRestart } from './player.js';
import { setStatus } from './messages.js';
import { draw } from './graph.js';
import { songTime } from '../time.js';
import { S, $ } from '../state.js';
import { fmtT1 } from '../lib/format.js';
import { snapT } from '../beat.js';
// ===== loop =====
export function loopWholeSong() {
  if (!S.dur) return;
  S.loop.a = 0;
  S.loop.b = Math.max(0.5, Math.floor((S.dur - 0.1) * 10) / 10);
  S.loop.on = true;
  $('#loopOn').checked = true;
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  updateLoopUI();
  draw();
  setStatus('The whole song repeats. Untick Repeat to stop looping.');
}
// hold on the lane: first hold sets the start, the next sets the end
export function holdLoopPoint(t) {
  const L = S.loop;
  if (L.a != null && L.b != null && t >= L.a && t <= L.b) {
    // hold inside a finished loop: clear it
    L.a = L.b = null;
    L.on = false;
    $('#loopOn').checked = false;
    S.passes = [];
    S.tPasses = [];
    S.ghost = [];
    updateLoopUI();
    draw();
    try {
      navigator.vibrate && navigator.vibrate(30);
    } catch (e) {}
    setStatus('Loop cleared.');
    return;
  }
  const which = L.a != null && L.b == null ? 'b' : 'a'; // hold outside a loop (or with none): a new loop starts here
  if (which === 'a') {
    L.b = null;
    L.on = false;
    $('#loopOn').checked = false;
    S.passes = [];
    S.tPasses = [];
    S.ghost = [];
  }
  setLoopPoint(which, t);
  try {
    navigator.vibrate && navigator.vibrate(30);
  } catch (e) {}
  setStatus(
    which === 'a'
      ? 'Loop start set at ' + fmtT1(L.a) + '. Hold again where the loop should end.'
      : 'Loop set ' + fmtT1(L.a) + ' – ' + fmtT1(L.b) + '. Repeat is on.',
  );
}
export function loopActive() {
  const L = S.loop;
  return L.on && L.a != null && L.b != null && L.b - L.a >= 0.5;
}
export function loopStart() {
  return Math.max(0, S.loop.a - S.loop.lead);
}
export function inLoop(t) {
  return S.loop.a != null && S.loop.b != null && t >= S.loop.a && t <= S.loop.b;
}
function setLoopPoint(which, at) {
  if (!S.dur) return;
  const raw = Math.max(0, Math.min(S.dur, at == null ? songTime() : at)),
    sn = snapT(raw),
    t = sn !== raw ? Math.round(Math.max(0, Math.min(S.dur, sn)) * 100) / 100 : Math.round(raw * 10) / 10,
    L = S.loop; // on the beat grid (like the handles) when the song has one
  L[which] = t;
  if (L.a != null && L.b != null && L.b < L.a) {
    const x = L.a;
    L.a = L.b;
    L.b = x;
  }
  if (L.a != null && L.b != null && L.b - L.a >= 0.5 && !L.on && which === 'b') {
    L.on = true;
    $('#loopOn').checked = true;
  }
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  updateLoopUI();
  draw();
}
export function isWholeLoop() {
  const L = S.loop;
  return L.on && L.a != null && L.b != null && L.a <= 0.05 && L.b >= S.dur - 0.5;
}
export function updateLoopUI() {
  sheetLoopMark();
  offerLoop();
  {
    const L = S.loop;
    if (L.a != null && L.b != null && L.b - L.a >= 0.5 && !L.on) {
      L.on = true;
      $('#loopOn').checked = true;
    }
  }
  paintSongLoop();
  const L = S.loop,
    ready = L.a != null && L.b != null && L.b - L.a >= 0.5;
  $('#loopOn').disabled = !ready;
  if (!ready) {
    L.on = false;
    $('#loopOn').checked = false;
  }
  $('#clearLoop').hidden = L.a == null && L.b == null;
  const el = $('#loopInfo');
  if (L.a == null && L.b == null) {
    el.textContent =
      'Hold your finger on the pitch lane where the loop should start, then hold again where it should end. It repeats until you hold inside the loop to clear it. Holding outside it starts a new loop.';
    return;
  }
  if (L.a != null && L.b == null) {
    el.innerHTML = 'Start ' + fmtT1(L.a) + ' · hold again on the lane where the loop should end.';
    return;
  }
  let s = (L.a != null ? fmtT1(L.a) : '…') + ' – ' + (L.b != null ? fmtT1(L.b) : '…');
  if (L.a != null && L.b != null && L.b - L.a < 0.5) s += ' · make the section longer';
  if (S.passes.length) {
    s +=
      ' · passes: ' +
      S.passes
        .slice(-6)
        .map((v, i, a) => (i === a.length - 1 ? '<b>' + v + '%</b>' : v + '%'))
        .join(' · ');
    const tl = S.tPasses[S.tPasses.length - 1];
    if (tl != null) s += ' · timing last pass <b>' + tl + '%</b>';
  }
  el.innerHTML = s;
}

// called once at the start
export function initLoop() {
  $('#loopOn').addEventListener('change', (e) => {
    S.loop.on = e.target.checked;
    S.passes = [];
    S.tPasses = [];
    S.ghost = [];
    S.pass = { n: 0, hit: 0, sum: 0 };
    if (S.loop.on && S.playing) {
      const t = songTime();
      if (t < loopStart() || t >= S.loop.b) loopRestart();
    }
    updateLoopUI();
    draw();
  });
  $('#lead').addEventListener('change', (e) => {
    S.loop.lead = +e.target.value;
  });
  $('#clearLoop').addEventListener('click', () => {
    S.loop.a = S.loop.b = null;
    S.loop.on = false;
    S.passes = [];
    S.tPasses = [];
    S.ghost = [];
    updateLoopUI();
    draw();
  });
}
