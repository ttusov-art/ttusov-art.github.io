// Tools for the whole pitch line or the selection: Smooth, Align to grid, moving it in time, Sensitivity, and finding the
// line again.
import { S } from '../state.js';
import { setupMark } from './setup-guide.js';
import { stop } from './player.js';
import { draw } from './graph.js';
import { beatP, curT, gridAt, segAt, snapT } from '../beat.js';
import { median } from '../lib/pitch.js';
import { fmtT1 } from '../lib/format.js';
import { keyName } from '../lib/music.js';
import { libUpdate } from '../storage.js';
import { setStatus } from './messages.js';
import { pushUndo, targetEdited, flushEdits } from './edits.js';
import { RANGES } from '../lib/ranges.js';
import { selRange, updateSelInfo, setTarget } from './note-editor.js';
import { pitchLineOf, rangeKey } from '../ranges.js';

// Smooth: turn the sung line into flat piano-style notes (selection, or whole song)
// notes outside the song's key cost a little extra, so a slightly off singer lands on the key's note
// (a clearly sung accidental still wins); minor keys also accept the raised 6th and 7th
function keyPenalty() {
  const k = S.mkey;
  if (!k || k.tonic == null) return null;
  const steps = k.mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11],
    soft = k.mode === 'minor' ? [9, 11] : [];
  const pen = new Float32Array(12);
  for (let pc = 0; pc < 12; pc++) {
    const d = (((pc - k.tonic) % 12) + 12) % 12;
    pen[pc] = steps.includes(d) ? 0 : soft.includes(d) ? 0.15 : 0.35;
  }
  return pen;
}
function smoothNotes(runV, fps) {
  // dynamic programming over semitones: stay on a note unless the pitch clearly moves
  let mn = 1e9,
    mx = -1e9;
  for (const v of runV)
    if (!isNaN(v)) {
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
  const lo = Math.floor(mn) - 1,
    K = Math.ceil(mx) + 1 - lo + 1,
    L = runV.length,
    lam = 0.12 * fps;
  let D = new Float64Array(K),
    N = new Float64Array(K);
  const bp = new Uint8Array(L * K); // 1 = came from another note
  const kp = keyPenalty(),
    pk = new Float32Array(K);
  if (kp) for (let k = 0; k < K; k++) pk[k] = kp[(((lo + k) % 12) + 12) % 12];
  const fc = (v, k) => (isNaN(v) ? 0 : Math.min(2.25, (v - (lo + k)) ** 2) + pk[k]);
  for (let k = 0; k < K; k++) D[k] = fc(runV[0], k);
  const bestFrom = new Int16Array(L);
  for (let i = 1; i < L; i++) {
    let bk = 0;
    for (let k = 1; k < K; k++) if (D[k] < D[bk]) bk = k;
    bestFrom[i] = bk;
    for (let k = 0; k < K; k++) {
      const stay = D[k],
        jump = D[bk] + lam;
      if (jump < stay) {
        N[k] = jump + fc(runV[i], k);
        bp[i * K + k] = 1;
      } else {
        N[k] = stay + fc(runV[i], k);
        bp[i * K + k] = 0;
      }
    }
    const t = D;
    D = N;
    N = t;
  }
  let k = 0;
  for (let j = 1; j < K; j++) if (D[j] < D[k]) k = j;
  const out = new Int16Array(L);
  for (let i = L - 1; i >= 0; i--) {
    out[i] = lo + k;
    if (i > 0 && bp[i * K + k]) k = bestFrom[i];
  }
  return out;
}
// Align to grid: move every note start, change and end of a smoothed line to the nearest quarter of a beat
// how much to move a set of note starts so most land on beats and eighths (0 if no clear gain); at most about a quarter beat either way
function bestLineShift(starts) {
  if (starts.length < 6 || !S.beat) return 0;
  const P = segAt(starts[0]).P,
    w = 0.03,
    gs = (x) => Math.exp(-0.5 * (x / w) * (x / w));
  const score = (d) => {
    let s = 0;
    for (const t of starts) {
      const x = t + d,
        sg = segAt(x),
        u = (x - sg.off) / sg.P;
      const db = Math.abs(u - Math.round(u)) * sg.P,
        de = (Math.abs(2 * u - Math.round(2 * u)) * sg.P) / 2,
        dq = (Math.abs(4 * u - Math.round(4 * u)) * sg.P) / 4;
      s += gs(db) + 0.6 * gs(de) + 0.3 * gs(dq);
    }
    return s;
  };
  const s0 = score(0);
  let bd = 0,
    bs = s0;
  for (let d = -0.3 * P; d <= 0.3 * P; d += 0.005) {
    const v = score(d);
    if (v > bs) {
      bs = v;
      bd = d;
    }
  }
  return Math.abs(bd) > 0.02 && bs > s0 * 1.15 ? bd : 0;
}
// move the whole line (or the selected part) earlier / later by a quarter beat (0.05 s without a beat grid)
export function edShiftLine(dir) {
  if (!S.tT || !S.tM) return;
  const T = S.tT,
    M = S.tM,
    n = T.length,
    r = selRange(),
    i0 = r ? r.i0 : 0,
    i1 = r ? r.i1 : n - 1,
    dt = (T[n - 1] - T[0]) / Math.max(1, n - 1);
  const d = dir * (S.beat ? beatP(r ? r.a : curT()) / 4 : 0.05),
    k = Math.round(d / dt);
  if (!k) return;
  pushUndo();
  const out = Float32Array.from(M);
  for (let i = i0; i <= i1; i++) out[i] = NaN;
  for (let i = i0; i <= i1; i++) {
    const j = i + k;
    if (j >= 0 && j < n) out[j] = M[i];
  }
  if (r) {
    // the place the selection left: a note that continues outside the selection is stretched into it, so no gap opens
    if (k > 0 && i0 > 0 && !isNaN(M[i0 - 1]) && !isNaN(M[i0]))
      for (let i = i0; i < Math.min(n, i0 + k); i++) if (isNaN(out[i])) out[i] = M[i0 - 1];
    if (k < 0 && i1 < n - 1 && !isNaN(M[i1 + 1]) && !isNaN(M[i1]))
      for (let i = Math.max(0, i1 + k + 1); i <= i1; i++) if (isNaN(out[i])) out[i] = M[i1 + 1];
  }
  if (S.sel) {
    S.sel = { ...S.sel, a: S.sel.a + k * dt, b: S.sel.b + k * dt };
    updateSelInfo();
  }
  S.tM = out;
  targetEdited(
    (r ? 'Selection' : 'Whole line') +
      ' moved ' +
      (dir < 0 ? 'earlier' : 'later') +
      ' by ' +
      (S.beat ? 'a quarter beat' : '0.05 s') +
      '. Undo brings it back.',
  );
}
export function edAlign() {
  if (!S.tT || !S.tM) return;
  if (S.beat && !selRange()) setTimeout(() => setupMark('align'), 0);
  if (!S.beat) {
    setStatus('This song has no beat grid yet. Detect it or use Tap tempo first.', true);
    return;
  }
  const T = S.tT,
    M = S.tM,
    r = selRange(),
    i0 = r ? r.i0 : 0,
    i1 = r ? r.i1 : T.length - 1;
  if (i1 - i0 < 2) return;
  const dt = Math.max(0.002, (T[i1] - T[i0]) / (i1 - i0)),
    snap = (t) => gridAt(t, 4);
  const ta = r ? r.a : -1e9,
    tb = r ? r.b : 1e9;
  let voiced = 0,
    whole = 0;
  for (let i = i0; i <= i1; i++)
    if (!isNaN(M[i])) {
      voiced++;
      if (M[i] === Math.round(M[i])) whole++;
    }
  if (!voiced) {
    setStatus('There is no line to align here.', true);
    return;
  }
  if (whole < voiced * 0.9) {
    setStatus('Smooth the line first: Align to grid works on clean notes.', true);
    return;
  }
  // notes = runs of the same pitch
  const segs = [];
  for (let i = i0; i <= i1; i++) {
    const m = M[i];
    if (isNaN(m)) continue;
    const L = segs[segs.length - 1];
    if (L && L.m === m && L.last === i - 1) {
      L.last = i;
      L.b = T[i] + dt;
    } else segs.push({ m, a: T[i], b: T[i] + dt, last: i });
  }
  // first find how far the line is consistently early or late (per tempo section) and move it by that, so notes snap to the right side
  const groups = new Map();
  for (const g of segs) {
    const k = segAt(g.a).i;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(g);
  }
  const shifts = [];
  for (const gs of groups.values()) {
    const d = bestLineShift(gs.map((g) => g.a));
    if (d) {
      gs.forEach((g) => {
        g.a += d;
        g.b += d;
      });
      shifts.push(d);
    }
  }
  // snap the edges; a note that would shrink to nothing gives its time to its neighbour
  let fin = [];
  for (const g of segs) {
    let a = Math.max(ta, Math.min(tb, snap(g.a))),
      b = Math.max(ta, Math.min(tb, snap(g.b)));
    const P = fin[fin.length - 1];
    if (P && a < P.b) a = P.b;
    if (b - a < beatP(g.a) / 8) {
      if (P && Math.abs(g.a - P.b) < dt * 2) P.b = Math.max(P.b, b);
      continue;
    }
    if (P && P.m === g.m && Math.abs(P.b - a) < 1e-6) {
      P.b = b;
      continue;
    }
    fin.push({ m: g.m, a, b });
  }
  pushUndo();
  const out = Float32Array.from(M);
  for (let i = i0; i <= i1; i++) out[i] = NaN;
  let k = 0;
  for (let i = i0; i <= i1; i++) {
    const t = T[i];
    while (k < fin.length - 1 && t >= fin[k].b - 1e-9) k++;
    const g = fin[k];
    if (g && t >= g.a - 1e-9 && t < g.b - 1e-9) out[i] = g.m;
  }
  const sh = shifts.length
    ? ' The line was ' +
      Math.round(Math.abs(shifts[0]) * 1000) +
      ' ms ' +
      (shifts[0] > 0 ? 'early' : 'late') +
      ', so it was first moved ' +
      (shifts[0] > 0 ? 'later' : 'earlier') +
      (shifts.length > 1 ? ' (each tempo section by its own amount)' : '') +
      '.'
    : '';
  S.tM = out;
  targetEdited(
    'Aligned ' +
      fin.length +
      ' notes ' +
      (r ? 'in ' + fmtT1(r.a) + '–' + fmtT1(r.b) : 'in the whole song') +
      ' to the nearest quarter beat.' +
      sh +
      ' Undo brings the old line back.',
  );
}
export function edSmooth() {
  if (!S.tT || !S.tM) return;
  S.smoothKeyMsg = S.mkey
    ? ' Notes lean to the key of ' + keyName(S.mkey) + '.'
    : ' (No key known: set it with the Key button for better notes.)';
  if (!selRange()) setTimeout(() => setupMark('smooth'), 0);
  const T = S.tT,
    M = S.tM,
    r = selRange(),
    i0 = r ? r.i0 : 0,
    i1 = r ? r.i1 : T.length - 1;
  const ta = r ? r.a : -1e9,
    tb = r ? r.b : 1e9;
  if (i1 - i0 < 2) return;
  const dt = Math.max(0.002, (T[i1] - T[i0]) / (i1 - i0)),
    fps = 1 / dt,
    GAP = 0.25,
    MINN = 0.1;
  // phrases: voiced runs, with short breaks closed
  const runs = [];
  for (let i = i0; i <= i1; i++) {
    if (isNaN(M[i])) continue;
    const last = runs[runs.length - 1];
    if (last && T[i] - T[last.e] <= GAP + dt * 1.5) last.e = i;
    else runs.push({ s: i, e: i });
  }
  if (!runs.length) {
    setStatus('There is no line to smooth here.', true);
    return;
  }
  const snapping = !!(S.beat && S.snap),
    out = Float32Array.from(M);
  let notes = 0;
  // octave slips: the pitch finder sometimes jumps exactly an octave up or down in the middle of a held note and back again.
  // Such a stretch (an octave jump out and back within 1.5 s) is moved back into the octave the note is sung in.
  let folded = 0;
  const fixOctaves = (a) => {
    const v = a.slice(),
      maxL = Math.round(1.5 * fps);
    for (let pass = 0; pass < 3; pass++) {
      let changed = false,
        lastI = -1;
      for (let j = 0; j < v.length; j++) {
        if (isNaN(v[j])) continue;
        if (lastI >= 0) {
          const d = v[j] - v[lastI];
          if (Math.abs(d) >= 10.5 && Math.abs(d) <= 13.5) {
            const dir = Math.sign(d);
            let back = -1,
              prev = j;
            for (let k = j + 1; k < v.length && k - j <= maxL; k++) {
              if (isNaN(v[k])) continue;
              const e = v[k] - v[prev];
              if (Math.abs(e) >= 10.5 && Math.abs(e) <= 13.5 && Math.sign(e) === -dir) {
                back = k;
                break;
              }
              prev = k;
            }
            if (back > 0) {
              for (let k = j; k < back; k++)
                if (!isNaN(v[k])) {
                  v[k] -= dir * 12;
                  folded++;
                }
              changed = true;
            }
          }
        }
        lastI = j;
      }
      if (!changed) break;
    }
    return v;
  };
  for (const run of runs) {
    const raw = fixOctaves(Array.from(M.subarray(run.s, run.e + 1)));
    const w = Math.round(0.4 * fps),
      st = Math.max(1, Math.round(w / 15));
    // ignore octave slips: frames far from the local median are treated as unknown
    const vals = raw.map((v, j) => {
      if (isNaN(v)) return v;
      const loc = [];
      for (let k = Math.max(0, j - w); k <= Math.min(raw.length - 1, j + w); k += st)
        if (!isNaN(raw[k])) loc.push(raw[k]);
      return Math.abs(v - median(loc)) > 8 ? NaN : v;
    });
    if (vals.every(isNaN)) continue;
    const q = smoothNotes(vals, fps);
    // segments in time
    let segs = [];
    for (let j = 0; j < q.length; j++) {
      const t = T[run.s + j];
      if (segs.length && segs[segs.length - 1].m === q[j]) segs[segs.length - 1].b = t + dt;
      else segs.push({ m: q[j], a: t, b: t + dt });
    }
    // fold very short notes into the closer neighbour
    for (let changed = true; changed && segs.length > 1;) {
      changed = false;
      for (let j = 0; j < segs.length; j++) {
        const g = segs[j];
        if (g.b - g.a >= MINN) continue;
        const p = segs[j - 1],
          n = segs[j + 1],
          to = !p ? n : !n ? p : Math.abs(p.m - g.m) <= Math.abs(n.m - g.m) ? p : n;
        if (to === p) p.b = g.b;
        else n.a = g.a;
        segs.splice(j, 1);
        changed = true;
        break;
      }
      for (let j = segs.length - 1; j > 0; j--)
        if (segs[j].m === segs[j - 1].m) {
          segs[j - 1].b = segs[j].b;
          segs.splice(j, 1);
        }
    }
    // snap note starts, changes and ends to the beat grid
    let B = [segs[0].a, ...segs.map((g) => g.b)];
    if (snapping) B = B.map((t) => Math.max(ta, Math.min(tb, snapT(t))));
    let fin = [];
    segs.forEach((g, j) => {
      if (B[j + 1] - B[j] > 1e-6) {
        const last = fin[fin.length - 1];
        if (last && last.m === g.m) last.b = B[j + 1];
        else fin.push({ m: g.m, a: B[j], b: B[j + 1] });
      }
    });
    if (!fin.length) {
      const m = segs.reduce((x, y) => (y.b - y.a > x.b - x.a ? y : x)).m,
        a = snapping ? B[0] : segs[0].a;
      fin = [{ m, a, b: Math.max(a + dt, snapping ? a + beatP() / 2 : segs[segs.length - 1].b) }];
    }
    for (let i = run.s; i <= run.e; i++) out[i] = NaN;
    let j0 = run.s;
    while (j0 > i0 && T[j0 - 1] >= fin[0].a - 1e-9) j0--;
    for (let i = j0, k = 0; i <= i1; i++) {
      const t = T[i];
      if (t >= fin[fin.length - 1].b - 1e-9) break;
      while (k < fin.length - 1 && t >= fin[k].b - 1e-9) k++;
      if (t >= fin[k].a - 1e-9) out[i] = fin[k].m;
    }
    notes += fin.length;
  }
  pushUndo();
  S.tM = out;
  targetEdited(
    'Smoothed ' +
      (r ? fmtT1(r.a) + '–' + fmtT1(r.b) : 'the whole song') +
      ' into ' +
      notes +
      ' note' +
      (notes === 1 ? '' : 's') +
      (snapping ? ', lined up with the beats' : '') +
      '.' +
      (folded > 20 ? ' Octave slips moved back (' + (folded * dt).toFixed(1) + ' s).' : '') +
      (S.smoothKeyMsg || '') +
      ' Undo brings the old line back.',
  );
}
// loudness of the guide vocals at every point of the line, in dB below the song's loud singing (cached per song)
function gateLoudness() {
  const T = S.tT,
    buf = S.guideBuf;
  if (!T || !buf) return null;
  if (S.gateLoud && S.gateLoud.T === T && S.gateLoud.buf === buf) return S.gateLoud.db;
  const x = buf.getChannelData(0),
    sr = buf.sampleRate,
    W = Math.round(sr * 0.02),
    db = new Float32Array(T.length);
  for (let i = 0; i < T.length; i++) {
    const c = Math.round(T[i] * sr);
    let e = 0,
      n = 0;
    for (let j = Math.max(0, c - W); j < Math.min(x.length, c + W); j += 2) {
      e += x[j] * x[j];
      n++;
    }
    db[i] = n ? 10 * Math.log10(e / n + 1e-12) : -120;
  }
  const v = [];
  for (let i = 0; i < T.length; i++) if (!isNaN(S.tM[i]) || (S.tMorig && !isNaN(S.tMorig[i]))) v.push(db[i]);
  v.sort((a, b) => a - b);
  const ref = v.length ? v[Math.floor(v.length * 0.9)] : 0;
  for (let i = 0; i < db.length; i++) db[i] -= ref;
  S.gateLoud = { T, buf, db };
  return db;
}
export function gateLabel(v) {
  return v >= 100 ? '100% (everything)' : v + '%' + (v <= 20 ? ' (only loud singing)' : '');
}
export function applyGate(v) {
  const db = gateLoudness();
  if (!db) return;
  const thr = -45 + 42 * Math.pow(1 - v / 100, 0.6); // 100% keeps down to −45 dB; 50% ≈ −17 dB; 0% only within 3 dB of the loud singing
  if (!S.gateBase || S.gateBase.len !== S.tM.length) {
    pushUndo();
    S.gateBase = { len: S.tM.length, m: Float32Array.from(S.tM) };
  }
  const B = S.gateBase.m,
    M = new Float32Array(B.length);
  for (let i = 0; i < B.length; i++) M[i] = isNaN(B[i]) || db[i] < thr ? NaN : B[i];
  // drop tiny leftovers (shorter than 80 ms)
  for (let i = 0; i < M.length;) {
    if (isNaN(M[i])) {
      i++;
      continue;
    }
    let j = i;
    while (j < M.length && !isNaN(M[j])) j++;
    if (S.tT[j - 1] - S.tT[i] < 0.08) for (let k = i; k < j; k++) M[k] = NaN;
    i = j;
  }
  S.tM = M;
  const removed = B.reduce((a, x, i) => a + (!isNaN(x) && isNaN(M[i]) ? 1 : 0), 0);
  S.gating = true;
  try {
    targetEdited(
      v >= 100
        ? 'Pitch line sensitivity at 100%: the whole line is kept.'
        : 'Sensitivity ' + v + '%: ' + (removed * 0.01).toFixed(1) + ' s of quieter line hidden.',
    );
  } finally {
    S.gating = false;
  }
}
export async function edRefind(btn) {
  if (!S.guideBuf) return;
  const rk = rangeKey(S.curPart || S.part);
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Tap again: replaces all edits';
    setTimeout(() => {
      if (btn.isConnected) {
        delete btn.dataset.armed;
        btn.textContent = 'Find pitch line again';
      }
    }, 5000);
    return;
  }
  delete btn.dataset.armed;
  btn.disabled = true;
  stop();
  try {
    const pl = await pitchLineOf(
      S.guideBuf,
      (p) => {
        btn.textContent = 'Reading… ' + Math.round(p * 100) + '%';
      },
      rk,
    );
    const view = S.viewManual ? { ...S.view } : null;
    await flushEdits(); // an edit still waiting would be written over the new line
    setTarget(pl.tt, pl.mm);
    if (view) {
      S.view = view;
      S.viewManual = true;
    }
    if (S.cur && S.cur.libId != null)
      await libUpdate(S.cur.libId, {
        contour: Float32Array.from(pl.mm),
        contourOrig: Float32Array.from(pl.mm),
        tt: Float32Array.from(pl.tt),
        hop: pl.hop,
        t0: pl.t0,
      });
    draw();
    setStatus('New pitch line found using ' + RANGES[rk].label.toLowerCase() + '.');
  } catch (e) {
    setStatus('Could not read the pitch line: ' + ((e && e.message) || 'unknown error') + '.', true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Find pitch line again';
  }
}
