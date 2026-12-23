// Finds where notes start in a pitch line, and the whole note at one place. No page access.
import { median } from './pitch.js';

// T: times in s, M: pitch (NaN = rest). Gives [{ t, m: rounded note, kind: 'entry' (after a rest) or 'change' }]
export function findOnsets(T, M) {
  if (!T || !T.length) return [];
  const calm = smooth(M);
  return realNotes(T, calm, candidates(T, calm));
}
// each value becomes the middle one of its five neighbours, so single wrong readings disappear
function smooth(M) {
  const out = new Float32Array(M.length).fill(NaN);
  for (let i = 0; i < M.length; i++) {
    if (isNaN(M[i])) continue;
    out[i] = median(Array.from(M.slice(Math.max(0, i - 2), i + 3)).filter((v) => !isNaN(v)));
  }
  return out;
}
function candidates(T, sm) {
  const found = [];
  let ref = null, // the note being held
    last = -1e9, // when it was last heard
    left = -1; // where the line left it
  for (let i = 0; i < T.length; i++) {
    const v = sm[i],
      t = T[i];
    if (isNaN(v)) continue;
    const rest = t - last;
    last = t;
    if (ref === null || rest > 0.12 || (rest >= 0.035 && Math.abs(v - ref) < 0.6)) {
      // after a rest, or the same note sung again
      found.push({ t, i, kind: 'entry' });
      ref = v;
      left = -1;
    } else if (Math.abs(v - ref) <= 0.6) {
      left = -1;
      ref = 0.9 * ref + 0.1 * v;
    } else {
      // away from the note for 70 ms: a new one
      if (left < 0) left = i;
      if (t - T[left] < 0.07) continue;
      found.push({ t: T[left], i: left, kind: 'change' });
      ref = median(Array.from(sm.slice(left, i + 1)).filter((x) => !isNaN(x)));
      left = -1;
    }
  }
  return found;
}
// leaves out glides, notes that are too short, and starts that are nearly the same
function realNotes(T, sm, found) {
  const out = [];
  found.forEach((o, k) => {
    const end = k + 1 < found.length ? found[k + 1].t : o.t + 1,
      start = []; // the first 180 ms decide which note it is
    let voiced = 0;
    for (let i = o.i; i < T.length && T[i] < end; i++) {
      if (isNaN(sm[i])) continue;
      if (T[i] < o.t + 0.18) start.push(sm[i]);
      voiced += i + 1 < T.length ? T[i + 1] - T[i] : 0.01;
    }
    if (start.length < 3 || voiced < 0.1) return;
    const m = Math.round(median(start)),
      prev = out[out.length - 1];
    if (prev && ((o.kind === 'change' && prev.m === m) || o.t - prev.t < 0.1)) return;
    out.push({ t: o.t, m, kind: o.kind });
  });
  return out;
}

// The whole note at place i of the line: { i0, i1 }, or null in a rest. A rest, a cut or another note ends it. A line edited or
// smoothed is exact, so there any other note ends it; one that is still as it was sung may wobble away for up to 70 ms.
export function noteAround(T, M, i) {
  if (!(i >= 0 && i < M.length) || isNaN(M[i])) return null;
  const exact = M[i] === Math.round(M[i]),
    walk = (dir, goOn) => {
      for (let j = i + dir; j >= 0 && j < M.length; j += dir)
        if (isNaN(M[j]) || Math.abs(T[j] - T[j - dir]) > 0.1 || !goOn(j)) return;
    };
  let note = M[i];
  if (!exact) {
    const near = [note]; // which note it is: the middle of what is sung 0.1 s around
    for (const dir of [-1, 1]) walk(dir, (j) => Math.abs(T[j] - T[i]) <= 0.1 && near.push(M[j]));
    note = median(near);
  }
  const end = (dir) => {
    let last = i;
    walk(dir, (j) => {
      if (Math.abs(M[j] - note) <= (exact ? 0.001 : 0.6)) last = j;
      else if (exact || Math.abs(T[j] - T[last]) > 0.07) return false;
      return true;
    });
    return last;
  };
  return { i0: end(-1), i1: end(1) };
}
