// The beat grid of the open song: where the beats and bars are, and what snaps to them. Changing it: js/ui/beat-editor.js.
// S.beat = first section {bpm, offset, bar, bpb, …}; S.beat.changes = [{t, bpm, bar}]: from time t (a beat) a new tempo.
// bar = time of a first beat of a bar, bpb = beats per bar.
import { S } from './state.js';
import { songTime } from './time.js';

export const LABELW = 44; // width of the note names left of the pitch graph

export function beatSegs() {
  if (!S.beat) return [];
  const all = [{ ref: S.beat, t0: -1e9, off: S.beat.offset }].concat(
    (S.beat.changes || [])
      .slice()
      .sort((a, b) => a.t - b.t)
      .map((c) => ({ ref: c, t0: c.t, off: c.t })),
  );
  all.forEach((s, i) => {
    s.i = i;
    s.P = 60 / s.ref.bpm;
    s.t1 = i + 1 < all.length ? all[i + 1].t0 : 1e9;
    s.cut = s.t1 - 0.35 * s.P;
  });
  return all; // grid points in (cut, t1) are dropped: no sliver of a beat just before a tempo change
}
export function segAt(t) {
  const a = beatSegs();
  let r = a[0];
  for (const s of a) if (t >= s.t0 - 1e-6) r = s;
  return r;
}
export function curT() {
  return S.playing ? songTime() : S.pos;
}
export function beatP(t) {
  return S.beat ? segAt(t == null ? curT() : t).P : 0;
}
export function gridAt(t, div) {
  const s = segAt(t),
    st = s.P / div;
  let r = Math.max(s.t0, s.off + Math.round((t - s.off) / st) * st);
  if (r > s.cut) {
    let q = r;
    while (q > s.cut) q -= st;
    q = Math.max(s.t0, q);
    r = t - q < s.t1 - t ? q : s.t1;
  }
  return Math.min(s.t1, r);
} // nearest grid point (beat / div)
export function beatsIn(a, b, div, fn) {
  // every grid point (beat / div) from a to b: fn(t, k, seg), k counted from the section's anchor
  for (const s of beatSegs()) {
    const lo = Math.max(a, s.t0),
      hi = Math.min(b, s.t1);
    if (lo > hi) continue;
    const st = s.P / div;
    for (let k = Math.ceil((lo - s.off) / st - 1e-6); ; k++) {
      const t = s.off + k * st;
      if (t > hi + 1e-6 || t > s.cut) break;
      fn(t, k, s);
    }
  }
}
export function hasBars() {
  return !!S.beat && (S.beat.bar != null || (S.beat.changes || []).some((c) => c.bar != null));
}
// snap step: the smallest beat line on screen (see visDiv)
function lanePps() {
  let cw = S.laneCW;
  if (!cw) {
    const c = document.getElementById('lane');
    cw = (c && c.clientWidth) || 600;
  }
  return cw - LABELW > 0 ? (cw - LABELW) / S.win : 50;
} // width remembered by size(), not re-measured many times a frame
// the smallest beat lines on screen (1 = beats, 2 = eighths, 4 = sixteenths); everything snaps to them
export function visDiv(t) {
  if (!S.beat) return 1;
  const P = beatP(t),
    pps = lanePps();
  if (S.altHeld || S.win <= 1.0001 || (pps * P) / 4 >= 24) return 4;
  if ((pps * P) / 2 >= 12) return 2;
  return 1;
}
export function snapDiv() {
  return visDiv();
}
export function snapStep(t) {
  return S.beat && S.snap ? beatP(t) / snapDiv() : 0;
}
export function snapT(t) {
  if (!S.beat || !S.snap) return t;
  return gridAt(t, snapDiv());
} // ===== bars: which beat is "1" (beat.bar = time of a first beat, beat.bpb = beats per bar) =====
export function beatsPerBar() {
  return S.beat && [2, 3, 4, 6].includes(S.beat.bpb) ? S.beat.bpb : 4;
}
export function barPos(k, s) {
  // position in the bar (0 = beat 1) of beat k of tempo section s (beat k is at s.off + k·P)
  s = s || beatSegs()[0];
  const n = beatsPerBar(),
    one = s.ref.bar != null ? Math.round((s.ref.bar - s.off) / s.P) : 0;
  return (((k - one) % n) + n) % n;
}
// zoomed out, beat lines would crowd the graph (3.2.22): how many beats apart the drawn lines are.
// 1 = every beat; otherwise whole bars (beats per bar × 1, 2, 4 …), so a line is always a beat 1
export const BEAT_MIN_PX = 14,
  BAR_MIN_PX = 24;
export function lineEvery(beatPx, perBar) {
  if (beatPx >= BEAT_MIN_PX) return 1;
  let m = 1;
  while (m < 64 && perBar * m * beatPx < BAR_MIN_PX) m *= 2;
  return perBar * m;
}
// is beat k of tempo section s one of the drawn lines? (counted from beat 1, like barPos)
export function lineAt(k, s, every) {
  if (every <= 1) return true;
  s = s || beatSegs()[0];
  const one = s.ref.bar != null ? Math.round((s.ref.bar - s.off) / s.P) : 0;
  return (((k - one) % every) + every) % every === 0;
}
// next / previous half-beat line from t (dir 0: nearest); without a beat grid, steps of 0.25 s
export function stepGrid(t, dir, full) {
  const clamp = (x) => Math.max(0, Math.min(S.dur, x));
  if (!(S.beat && S.snap)) {
    const st = full ? 1 : 0.25,
      k = t / st;
    return clamp((dir > 0 ? Math.floor(k + 1e-6) + 1 : dir < 0 ? Math.ceil(k - 1e-6) - 1 : Math.round(k)) * st);
  }
  const div = full ? 1 : snapDiv();
  if (!dir) return clamp(gridAt(t, div));
  const s = segAt(dir < 0 ? t - 1e-4 : t),
    st = s.P / div,
    k = (t - s.off) / st; // a tempo change is itself a grid line
  if (dir > 0) {
    const r = s.off + (Math.floor(k + 1e-6) + 1) * st;
    return clamp(r > s.cut ? s.t1 : r);
  }
  let r = s.off + (Math.ceil(k - 1e-6) - 1) * st;
  while (r > s.cut) r -= st;
  return clamp(Math.max(s.t0, r));
}
