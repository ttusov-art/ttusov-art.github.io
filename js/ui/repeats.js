// Repeats: a fix in one line can go to the other lines with the same words and the same melody.
import { S, $ } from '../state.js';
import { idxAt } from '../target.js';
import { fmtT, esc } from '../lib/format.js';
import { setStatus } from './messages.js';
import { undoPush, pushUndo, targetEdited, lyrChanged } from './edits.js';

const repNorm = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
function repLineAt(t) {
  let i = -1;
  S.lyrics.forEach((l, k) => {
    if (l.t != null && l.t <= t + 1e-3) i = k;
  });
  if (i < 0) return null;
  const nx = S.lyrics.slice(i + 1).find((l) => l.t != null);
  return { i, L: S.lyrics[i], end: nx ? nx.t : S.dur };
}
// do two stretches of the pitch line look alike (same melody, allowing up to 0.3 s shift)?
function repSimilar(ta, tb, len) {
  const T = S.tT,
    M = S.tM,
    n = M.length;
  if (!T || !n) return false;
  const a0 = idxAt(ta),
    a1 = idxAt(ta + len),
    b0 = idxAt(tb);
  let best = 9;
  for (let lag = -30; lag <= 30; lag++) {
    let sum = 0,
      cnt = 0,
      av = 0;
    for (let q = a0; q <= a1; q++) {
      const v = M[q];
      if (isNaN(v)) continue;
      av++;
      const j = b0 + (q - a0) + lag;
      if (j < 0 || j >= n || isNaN(M[j])) continue;
      sum += Math.abs(v - M[j]);
      cnt++;
    }
    if (av >= 20 && cnt / av >= 0.7) best = Math.min(best, sum / cnt);
  }
  return best <= 0.45;
}
export function repHide() {
  const b = $('#repOffer');
  if (b) {
    b.hidden = true;
    b.innerHTML = '';
  }
  S.repOffer = null;
}
// high: what was changed stands in the upper half of the graph, so the question goes to the lower one (css/editor.css; sideways it is always at the top)
function repShow(html, onApply, high) {
  const b = $('#repOffer');
  b.classList.toggle('low', !!high);
  b.innerHTML = html;
  b.hidden = false;
  try {
    navigator.vibrate && navigator.vibrate([20, 60, 20]);
  } catch (e) {} // right under the graph, so it is seen while editing
  b.querySelectorAll('.rep-chip').forEach((c) =>
    c.addEventListener('click', () => {
      c.classList.toggle('on');
      const n = b.querySelectorAll('.rep-chip.on').length,
        go = b.querySelector('[data-go]');
      go.disabled = !n;
      go.textContent = n > 1 ? 'Apply to ' + n : 'Apply';
    }),
  );
  b.querySelector('[data-go]').addEventListener('click', () => {
    const pick = [...b.querySelectorAll('.rep-chip')].map((c) => c.classList.contains('on'));
    repHide();
    onApply(pick);
  });
  b.querySelector('[data-no]').addEventListener('click', repHide);
}
function repChips(list) {
  return list.map((x) => '<button type="button" class="rep-chip on">' + fmtT(x.t) + '</button>').join('');
}
// notes: compare the line as it was (top of the undo list) with now; find the changed stretch and look for it in the repeats
export function repCheckNotes() {
  if (!S.editMode || S.sug || !S.lyrics.length) return;
  const base = S.undo[S.undo.length - 1];
  if (!(base instanceof Float32Array) || base === S.repSeen || base.length !== S.tM.length) return;
  S.repSeen = base;
  const T = S.tT,
    M = S.tM,
    n = M.length,
    same = (a, b) => (isNaN(a) && isNaN(b)) || Math.abs(a - b) < 0.005;
  let i0 = -1,
    i1 = -1;
  for (let i = 0; i < n; i++)
    if (!same(base[i], M[i])) {
      if (i0 < 0) i0 = i;
      i1 = i;
    }
  if (i0 < 0) return;
  const ln = repLineAt(T[i0]);
  if (!ln || T[i1] >= ln.end) return;
  const key = repNorm(ln.L.text);
  if (!key) return;
  const rel = T[i0] - ln.L.t,
    pad = Math.round(0.5 / (T[1] - T[0] || 0.01)),
    a0 = Math.max(idxAt(ln.L.t), i0 - pad),
    a1 = Math.min(idxAt(ln.end) - 1, i1 + pad),
    found = [];
  S.lyrics.forEach((R, k) => {
    if (k === ln.i || R.t == null || repNorm(R.text) !== key) return;
    const g = idxAt(R.t + rel) - i0;
    let best = null;
    for (let lag = -30; lag <= 30; lag++) {
      const off = g + lag;
      let sum = 0,
        cnt = 0,
        bv = 0;
      for (let q = a0; q <= a1; q++) {
        const v = base[q];
        if (isNaN(v)) continue;
        bv++;
        const w = M[q + off];
        if (q + off < 0 || q + off >= n || isNaN(w)) continue;
        let d = Math.abs(v - w);
        if (q >= i0 && q <= i1 && same(M[q], w)) d = 0;
        sum += d;
        cnt++;
      }
      if (bv && cnt / bv >= 0.7) {
        const sc = sum / cnt;
        if (!best || sc < best.sc) best = { sc, off };
      }
    }
    if (!best || best.sc > 0.45) return;
    let already = true;
    for (let q = i0; q <= i1; q++)
      if (!same(M[q], M[q + best.off])) {
        already = false;
        break;
      }
    if (already) return;
    found.push({ t: R.t, off: best.off });
  });
  if (!found.length) return;
  repShow(
    '<span>Same change for ' +
      (found.length > 1 ? found.length + ' repeats' : 'the repeat') +
      ' of “' +
      esc(ln.L.text.length > 40 ? ln.L.text.slice(0, 38) + '…' : ln.L.text) +
      '”?</span><div class="row">' +
      repChips(found) +
      '</div><div class="row"><button type="button" class="primary" data-go>' +
      (found.length > 1 ? 'Apply to ' + found.length : 'Apply') +
      '</button><button type="button" class="link-btn" data-no>Not now</button></div>',
    (pick) => {
      const use = found.filter((x, k) => pick[k]);
      if (!use.length) return;
      pushUndo();
      S.repSeen = S.undo[S.undo.length - 1];
      for (const x of use)
        for (let q = i0; q <= i1; q++) {
          const j = q + x.off;
          if (j >= 0 && j < n) S.tM[j] = M[q];
        }
      S.repApplying = true;
      try {
        targetEdited(
          'The change was copied to ' +
            use.length +
            ' repeat' +
            (use.length > 1 ? 's' : '') +
            ' (' +
            use.map((x) => fmtT(x.t)).join(', ') +
            '). Undo takes it back.',
        );
      } finally {
        S.repApplying = false;
      }
    },
    (isNaN(M[i0]) ? base[i0] : M[i0]) > (S.view.lo + S.view.hi) / 2,
  );
}
// timing: a lyric line moved by hand → offer to move its repeats by the same amount
export function repCheckTime(i, delta) {
  const L = S.lyrics[i];
  if (!L || Math.abs(delta) < 0.02) return;
  const key = repNorm(L.text);
  if (!key) return;
  const t0 = L.t - delta,
    nx = S.lyrics.slice(i + 1).find((l) => l.t != null),
    len = Math.min(3, Math.max(1, (nx ? nx.t : S.dur) - L.t));
  const found = [];
  S.lyrics.forEach((R, k) => {
    if (k === i || R.t == null || repNorm(R.text) !== key || !repSimilar(t0, R.t, len)) return;
    const prev = S.lyrics
        .slice(0, k)
        .filter((l) => l.t != null)
        .pop(),
      next = S.lyrics.slice(k + 1).find((l) => l.t != null),
      nt = R.t + delta;
    if ((prev && nt <= prev.t + 0.05) || (next && nt >= next.t - 0.05) || nt < 0) return;
    found.push({ k, t: R.t });
  });
  if (!found.length) return;
  repShow(
    '<span>Move ' +
      (found.length > 1 ? 'the ' + found.length + ' repeats' : 'the repeat') +
      ' of “' +
      esc(L.text.length > 40 ? L.text.slice(0, 38) + '…' : L.text) +
      '” by ' +
      (delta > 0 ? '+' : '−') +
      Math.abs(delta).toFixed(2) +
      ' s too?</span><div class="row">' +
      repChips(found) +
      '</div><div class="row"><button type="button" class="primary" data-go>' +
      (found.length > 1 ? 'Apply to ' + found.length : 'Apply') +
      '</button><button type="button" class="link-btn" data-no>Not now</button></div>',
    (pick) => {
      const use = found.filter((x, k) => pick[k]);
      if (!use.length) return;
      undoPush({ lyrAll: S.lyrics.map((l) => ({ t: l.t, text: l.text })) });
      for (const x of use) S.lyrics[x.k].t = Math.round((S.lyrics[x.k].t + delta) * 1000) / 1000;
      lyrChanged();
      setStatus(
        'Moved ' +
          use.length +
          ' repeat' +
          (use.length > 1 ? 's' : '') +
          ' by ' +
          (delta > 0 ? '+' : '−') +
          Math.abs(delta).toFixed(2) +
          ' s.',
      );
    },
  );
}
