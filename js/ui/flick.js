// Movement that carries on after the finger is gone: the song gliding after a flick, and the page scrolling.
import { S } from '../state.js';
import { inTake } from '../time.js';
import { play, updateTime } from './player.js';
import { draw } from './graph.js';
import { tapFollow } from './lyric-editor.js';

// ===== the song: a fast swipe on the graph keeps gliding and slows down =====
export function stopGlide() {
  if (!S.glide) return;
  const g = S.glide;
  S.glide = null;
  if (g.resume) play();
}
// a finger catches the gliding song: it stands still under the finger. Returns null when nothing was gliding, else whether
// the song was playing before the flick and must play on when the finger is gone (3.16.3)
export function catchGlide() {
  const g = S.glide;
  S.glide = null;
  return g ? { resume: g.resume } : null;
}
// vel in song seconds per second; resume: play again when it has come to rest
export function startGlide(vel, resume) {
  const g = { vel: Math.max(-80, Math.min(80, vel)), resume, last: performance.now() };
  S.glide = g;
  const step = (now) => {
    if (S.glide !== g) return;
    const dt = Math.min(0.05, (now - g.last) / 1000);
    g.last = now;
    const was = S.pos;
    S.pos = inTake(Math.max(0, Math.min(S.dur, S.pos + g.vel * dt)));
    g.vel *= Math.exp(-dt / 0.35);
    updateTime();
    tapFollow();
    draw();
    if (Math.abs(g.vel) < 0.4 || S.pos <= 0 || S.pos >= S.dur || S.pos === was) {
      S.glide = null;
      if (g.resume) play();
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ===== the page: an up or down drag on the graph scrolls it (the graph blocks the browser's own scrolling) =====
// Uses the finger's place on the SCREEN (screenY), not in the page window (clientY): on iPhones clientY can lag behind
// while the page moves, so each scroll step looked like more finger movement and the page ran away downwards.
// d: the drag; d.sy the last place, d.ys the last few places with their time. t and end: the events' own times, so a busy
// phone does not make a quick flick look slow (3.16.4; the song's flick since 3.1.14)
export function pageDrag(d, y, t) {
  window.scrollBy(0, Math.max(-150, Math.min(150, d.sy - y)));
  d.sy = y;
  d.ys.push([t, y]);
  if (d.ys.length > 8) d.ys.shift();
}
let pageFling = null;
// true: the page was still moving
export function stopPageFling() {
  if (!pageFling) return false;
  cancelAnimationFrame(pageFling.raf);
  pageFling = null;
  return true;
}
export function startPageFling(d, end) {
  stopPageFling();
  const recent = d.ys.filter((x) => end - x[0] < 100);
  if (recent.length < 2) return;
  const first = recent[0],
    lastOne = recent[recent.length - 1];
  let v = -(lastOne[1] - first[1]) / Math.max(1, lastOne[0] - first[0]); // px per ms, page direction
  v = Math.max(-4, Math.min(4, v)); // a cap, so a glitchy reading can never throw the page far away
  if (Math.abs(v) < 0.15) return;
  let last = performance.now();
  const f = { raf: 0 };
  pageFling = f;
  const step = (t) => {
    if (pageFling !== f) return;
    const dt = Math.min(40, t - last),
      y0 = window.scrollY;
    last = t;
    window.scrollBy(0, v * dt);
    v *= Math.pow(0.996, dt);
    if (Math.abs(v) < 0.03 || window.scrollY === y0) {
      pageFling = null;
      return;
    }
    f.raf = requestAnimationFrame(step);
  };
  f.raf = requestAnimationFrame(step);
}
