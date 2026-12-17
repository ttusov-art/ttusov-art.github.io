// The melody of a line, drawn as a thin line under its words in the lyrics sheet, with a dot that runs along.
import { S, $ } from '../state.js';
import { targetAt } from '../target.js';

const lines = () => [...document.querySelectorAll('#sheetTable td.tap')];
const shapeOf = (td) => td.querySelector('.shape');

// which lines show their shape is remembered per song
const storeKey = () => (S.cur && S.cur.libId != null ? 'pc-shapes-' + S.cur.libId : null);
function savedRows() {
  const k = storeKey();
  if (!k) return [];
  try {
    return JSON.parse(localStorage.getItem(k) || '[]');
  } catch (e) {
    return [];
  }
}
function saveShapes() {
  const k = storeKey();
  if (!k) return;
  const r = lines()
    .filter(shapeOf)
    .map((td) => +td.dataset.r);
  try {
    if (r.length) localStorage.setItem(k, JSON.stringify(r));
    else localStorage.removeItem(k);
  } catch (e) {}
}
// the rows got other contents (a new PDF, a rebuilt sheet): the remembered numbers would point to other lines
export function forgetShapes() {
  try {
    localStorage.removeItem(storeKey());
  } catch (e) {}
}
function paintButton() {
  const all = lines(),
    on = all.length > 0 && all.every(shapeOf);
  $('#shapesAll').setAttribute('aria-pressed', String(on));
  $('#shapesAllLbl').textContent = on ? 'Hide all shapes' : 'Show all shapes';
  $('#shapesAll').hidden = !all.length;
}
// the sheet was drawn again: the shapes that were open come back
export function reopenShapes() {
  const rows = savedRows();
  paintButton();
  if (!rows.length) return;
  requestAnimationFrame(() => {
    lines().forEach((td) => {
      if (rows.includes(+td.dataset.r) && !shapeOf(td)) toggleShape(td);
    });
    paintButton();
  });
}
function setShapesAll(on) {
  lines().forEach((td) => {
    if (!!shapeOf(td) !== on) toggleShape(td);
  });
  saveShapes();
  paintButton();
}
function tapShape(td) {
  toggleShape(td);
  saveShapes();
  paintButton();
}
function toggleShape(td) {
  const old = shapeOf(td);
  if (old) {
    old.remove();
    return;
  }
  const box = document.createElement('div');
  box.className = 'shape';
  const a = +td.dataset.a,
    b = Math.min(+td.dataset.b, a + 15);
  if (!isFinite(a) || !isFinite(b) || !S.tT) {
    box.textContent = 'Time the lyrics first (Lyrics → Place lines automatically).';
    td.appendChild(box);
    return;
  }
  const pts = [];
  for (let k = 0; k < S.tT.length; k++) {
    const t = S.tT[k];
    if (t < a) continue;
    if (t > b) break;
    pts.push([t, S.tM[k]]);
  }
  const v = pts.filter((p) => !isNaN(p[1]));
  if (!v.length) {
    box.textContent = 'No melody found for this line.';
    td.appendChild(box);
    return;
  }
  drawShape(td, box, pts, v);
}
function drawShape(td, box, pts, sung) {
  // silence at both ends is cut off
  const tStart = sung[0][0] - 0.05,
    tEnd = sung[sung.length - 1][0] + 0.1;
  let lo = Math.min(...sung.map((p) => p[1])),
    hi = Math.max(...sung.map((p) => p[1]));
  const pad = Math.max(1, (4 - (hi - lo)) / 2);
  lo -= pad;
  hi += pad;
  const cv = document.createElement('canvas'),
    W = Math.max(80, td.clientWidth - 12),
    H = Math.round(Math.max(34, Math.min(70, (hi - lo) * 6))),
    dpr = devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
  box.appendChild(cv);
  td.appendChild(box);
  const g = cv.getContext('2d'),
    X = (t) => 2 + ((t - tStart) / (tEnd - tStart)) * (W - 4),
    Y = (m) => 2 + ((hi - m) / (hi - lo)) * (H - 4);
  box._map = { X, Y, tStart, tEnd };
  const dot = document.createElement('i');
  dot.className = 'shape-dot';
  dot.hidden = true;
  box.appendChild(dot);
  // drawn again in another colour for printing (in dark mode the screen colour is light and would not show on paper)
  box._draw = (ink) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.strokeStyle = ink || getComputedStyle(td).color;
    g.globalAlpha = ink ? 1 : 0.8;
    g.lineWidth = ink ? 1.8 : 1.5;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    let pen = false,
      last = null;
    for (const [t, m] of pts) {
      if (t < tStart || t > tEnd) continue;
      if (isNaN(m)) {
        pen = false;
        continue;
      }
      if (pen && t - last > 0.15) pen = false;
      if (pen) g.lineTo(X(t), Y(m));
      else g.moveTo(X(t), Y(m));
      pen = true;
      last = t;
    }
    g.stroke();
  };
  box._draw();
}
// the dots at song time t; in a short gap of the melody a dot keeps its height
export function moveDots(t) {
  document.querySelectorAll('#sheetTable .shape-dot').forEach((d) => {
    const m = d.parentElement._map;
    if (t < m.tStart || t > m.tEnd) {
      d.hidden = true;
      return;
    }
    let v = targetAt(t);
    if (isNaN(v)) v = d._last;
    if (v == null) {
      d.hidden = true;
      return;
    }
    d._last = v;
    d.hidden = false;
    d.style.left = m.X(t) + 'px';
    d.style.top = m.Y(v) + 'px';
  });
}
const redrawAll = (ink) => document.querySelectorAll('#sheetTable .shape').forEach((b) => b._draw && b._draw(ink));

export function initShapes() {
  $('#shapesAll').addEventListener('click', () =>
    setShapesAll($('#shapesAll').getAttribute('aria-pressed') !== 'true'),
  );
  $('#sheetTable').addEventListener('click', (e) => {
    const td = e.target.closest('td.tap');
    if (td) tapShape(td);
  });
  $('#sheetTable').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('td.tap')) {
      e.preventDefault();
      tapShape(e.target);
    }
  });
  window.addEventListener('beforeprint', () =>
    redrawAll(document.body.classList.contains('print-light') ? '#888' : '#000'),
  );
  window.addEventListener('afterprint', () => redrawAll());
}
