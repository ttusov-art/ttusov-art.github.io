// Reads a lyrics table out of a PDF: one column per part, rows in singing order, section labels on the left. No page access:
// the PDF reader (pdf.js) comes in as `lib`. readPdfTable() at the end shows the steps; all positions are from the top of the page.

// ----- step 1: what is on each page -----

// the drawn lines of a page (table borders): v = vertical {x, y0, y1}, h = horizontal {y, x0, x1}
async function drawnLines(lib, page, height) {
  const ops = await page.getOperatorList(),
    O = lib.OPS,
    found = { v: [], h: [] },
    saved = [];
  let m = [1, 0, 0, 1, 0, 0], // the PDF's current scale and shift
    path = null;
  const toPage = (x, y) => [m[0] * x + m[2] * y + m[4], height - (m[1] * x + m[3] * y + m[5])];
  ops.fnArray.forEach((f, i) => {
    const a = ops.argsArray[i];
    if (f === O.save) saved.push(m);
    else if (f === O.restore) m = saved.pop() || [1, 0, 0, 1, 0, 0];
    else if (f === O.transform) m = combine(m, a);
    else if (f === O.constructPath) path = a;
    else if (path && [O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke].includes(f)) {
      addPath(O, path, f === O.stroke || f === O.closeStroke, f === O.stroke, toPage, found);
      path = null;
    }
  });
  return found;
}
const combine = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
// keeps a straight line between two points; slanted and tiny ones are no borders
function addLine(found, a, b) {
  const dx = Math.abs(a[0] - b[0]),
    dy = Math.abs(a[1] - b[1]);
  if (dx < 0.6 && dy > 2) found.v.push({ x: (a[0] + b[0]) / 2, y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
  else if (dy < 0.6 && dx > 2)
    found.h.push({ y: (a[1] + b[1]) / 2, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) });
}
// some programs draw a border as a very thin filled shape: its middle is the line
function addThinShape(found, points) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  if (x1 - x0 < 2.5) addLine(found, [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]);
  else if (y1 - y0 < 2.5) addLine(found, [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]);
}
// one drawn path: its straight pieces when it is stroked (outlined), or the shape itself when it is filled
function addPath(O, [ops, args], stroked, outline, toPage, found) {
  let k = 0,
    cur = null,
    start = null,
    points = [];
  for (const op of ops) {
    if (op === O.moveTo) {
      cur = start = toPage(args[k], args[k + 1]);
      points = [cur];
      k += 2;
    } else if (op === O.lineTo) {
      const p = toPage(args[k], args[k + 1]);
      if (stroked) addLine(found, cur, p);
      cur = p;
      points.push(p);
      k += 2;
    } else if (op === O.rectangle) {
      const [x, y, w, h] = args.slice(k, k + 4),
        a = toPage(x, y),
        b = toPage(x + w, y + h);
      if (outline) {
        addLine(found, a, [a[0], b[1]]);
        addLine(found, [b[0], a[1]], b);
        addLine(found, a, [b[0], a[1]]);
        addLine(found, [a[0], b[1]], b);
      } else addThinShape(found, [a, b]);
      k += 4;
    } else if (op === O.curveTo) k += 6;
    else if (op === O.curveTo2 || op === O.curveTo3) k += 4;
    else if (op === O.closePath && stroked && cur && start) addLine(found, cur, start);
  }
  if (!stroked && points.length >= 4) addThinShape(found, points);
}
// the pieces of text of a page, put together by height: [{ y, items: [{ s, x, y, h, w }] }]
function textRows(content, height) {
  const items = content.items
    .filter((it) => it.str && it.str.trim())
    .map((it) => ({
      s: it.str.trim(),
      x: it.transform[4],
      y: height - it.transform[5],
      h: Math.abs(it.transform[3]) || 10,
      w: it.width || 0,
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const it of items) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(r.y - it.y) < 3) r.items.push(it);
    else rows.push({ y: it.y, items: [it] });
  }
  return rows;
}
async function readPages(lib, doc) {
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n),
      { height } = page.getViewport({ scale: 1 });
    const rows = textRows(await page.getTextContent(), height);
    // without its borders the table can still be read, only less exactly
    const lines = await drawnLines(lib, page, height).catch(() => ({ v: [], h: [] }));
    pages.push({ rows, ...lines });
  }
  return pages;
}

// ----- step 2: the part names at the top: the first row with at least 3 items, all of them short (SOPS  A1  A2  TENORS) -----
function findHead(pages) {
  const row = pages.flatMap((p) => p.rows).find((r) => r.items.length >= 3 && r.items.every((i) => i.s.length <= 14));
  if (!row) throw new Error('could not find the part names at the top of the columns');
  const cols = row.items.map((i) => ({ name: i.s, x: i.x })).sort((a, b) => a.x - b.x),
    above = pages[0].rows.find((r) => r !== row && r.y < row.y);
  return { y: row.y, cols, title: above ? above.items.map((i) => i.s).join(' ') : '' };
}

// ----- step 3: the lines of text in each column: { p: page, k: column (-1 = section labels), y, h, s, x0, x1 } -----
function textLines(pages, head) {
  const names = head.cols.map((c) => c.name.toUpperCase()),
    colOf = (x) => head.cols.findLastIndex((c) => x >= c.x - 8),
    lines = [];
  pages.forEach(({ rows }, p) => {
    for (const r of rows) {
      const repeatedHead = r.items.every((i) => names.includes(i.s.toUpperCase())),
        pageNumber = r.items.length === 1 && /^\d+$/.test(r.items[0].s),
        aboveTable = p === 0 && r.y < head.y;
      if (repeatedHead || pageNumber || aboveTable) continue;
      for (const it of r.items) {
        const k = colOf(it.x),
          last = lines.findLast((l) => l.p === p && l.k === k);
        if (last && Math.abs(last.y - it.y) < 3) {
          last.s += ' ' + it.s;
          last.x1 = Math.max(last.x1, it.x + it.w);
        } else lines.push({ p, k, y: it.y, h: it.h, s: it.s, x0: it.x, x1: it.x + it.w });
      }
    }
  });
  return lines;
}

// ----- step 4: lines that were wrapped inside one cell are put together again -----

// a line starting with a capital letter (other than the word I) begins a new lyric line
const startsWithCapital = (t) => /^["“'‘(]?[A-ZÀ-Ý]/.test(t) && !/^["“'‘(]?I([\s'’]|$)/.test(t);

// cells: { p, k, top, bottom, text }
function joinLines(lines, pages, head) {
  const x = head.cols.map((c) => c.x),
    columns = [-1, ...x.keys()].map((k) => lines.filter((l) => l.k === k).sort((a, b) => a.p - b.p || a.y - b.y));
  // wrapped lines sit closer together than separate cells: the smallest distance is the line spacing
  const gaps = columns.flatMap((c) => c.slice(1).map((l, i) => (l.p === c[i].p ? Math.round(l.y - c[i].y) : 0)));
  const spacing = Math.min(...gaps.filter((g) => g > 2)),
    near = (isFinite(spacing) ? spacing : 20) * 1.12;
  const narrowest = x.length > 1 ? Math.min(...x.slice(1).map((v, i) => v - x[i])) : 200;
  const columnWidth = (k) => (k < 0 ? x[0] - 8 : k + 1 < x.length ? x[k + 1] - x[k] : narrowest);
  // with a drawn table, the cell's real width runs to the next vertical border on the right (wider for merged cells)
  const cellWidth = (l) => {
    const beside = pages[l.p].v.filter((v) => v.y0 <= l.y - 2 && v.y1 >= l.y - 4).map((v) => v.x),
      left = Math.max(...beside.filter((v) => v <= l.x0 + 1)),
      right = Math.min(...beside.filter((v) => v > l.x0 + 6));
    return isFinite(left) && isFinite(right) ? right - left : columnWidth(l.k);
  };
  // a horizontal border between two lines always starts a new cell
  const borderBetween = (a, b) =>
    pages[b.p].h.some((h) => h.y > a.y + 1 && h.y < b.y - b.h * 0.5 && h.x0 <= b.x0 + 4 && h.x1 >= b.x0 + 4);
  // a line only continues the cell above if its first word would not have fitted there
  const continues = (a, b) => {
    if (borderBetween(a, b)) return false;
    if (b.k < 0) return true;
    if (startsWithCapital(b.s)) return false;
    if (!a.x1 || !b.x1) return true;
    const letter = (b.x1 - b.x0) / Math.max(1, b.s.length),
      firstWord = (b.s.split(' ')[0].length + 1) * letter;
    return a.x1 - a.x0 + firstWord > cellWidth(a) - 16;
  };
  const cells = [];
  for (const column of columns) {
    column.forEach((l, i) => {
      const above = column[i - 1];
      if (above && above.p === l.p && l.y - above.y <= near && continues(above, l)) {
        const c = cells[cells.length - 1];
        c.text += ' ' + l.s;
        c.bottom = l.y + l.h;
      } else cells.push({ p: l.p, k: l.k, top: l.y, bottom: l.y + l.h, text: l.s });
    });
  }
  return cells;
}

// ----- step 5: no border between two columns next to a cell means it was merged: its text belongs to both -----
function mergedCells(cells, pages, head) {
  // where the border on the left of each column is: the place with the most line near the column's name
  const borders = pages.map(({ v }) =>
    head.cols.map((c, j) => {
      const length = {};
      if (j > 0)
        v.filter((l) => l.x <= c.x + 3 && l.x >= c.x - 24).forEach((l) => {
          const x = Math.round(l.x);
          length[x] = (length[x] || 0) + (l.y1 - l.y0);
        });
      const best = Object.keys(length).sort((a, b) => length[b] - length[a])[0];
      return best == null ? null : +best;
    }),
  );
  const hasBorder = (p, j, y) =>
    borders[p][j] == null ||
    pages[p].v.some((l) => Math.abs(l.x - borders[p][j]) < 2.5 && l.y0 <= y + 1 && l.y1 >= y - 1);
  const more = [];
  for (const c of cells) {
    if (c.k < 0) continue;
    for (let j = c.k + 1; j < head.cols.length && !hasBorder(c.p, j, c.top - 3); j++)
      more.push({ ...c, k: j, cont: true });
  }
  return more;
}

// ----- step 6: cells at the same height are one row of the table -----
function tableRows(cells, count) {
  const rows = [];
  let row = null;
  for (const c of cells.sort((a, b) => a.p - b.p || a.top - b.top || a.k - b.k)) {
    const taken = row && (c.k < 0 ? row.label : row.cells[c.k] != null);
    if (!row || row.p !== c.p || c.top > row.bottom + 1 || taken) {
      row = { p: c.p, bottom: c.bottom, label: null, cells: new Array(count).fill(null), cont: null };
      rows.push(row);
    }
    const text = c.text.replace(/\s+/g, ' ').trim();
    if (c.k < 0) row.label = text;
    else row.cells[c.k] = text;
    if (c.cont) {
      row.cont = row.cont || new Array(count).fill(false);
      row.cont[c.k] = true;
    }
    row.bottom = Math.max(row.bottom, c.bottom);
  }
  return rows.map(({ label, cells, cont }) => (cont ? { label, cells, cont } : { label, cells }));
}

// the whole PDF (its bytes) as a sheet: { title, cols, rows: [{ label, cells, cont }] }; cont marks a cell merged with the one before it
export async function readPdfTable(lib, data) {
  const pages = await readPages(lib, await lib.getDocument({ data }).promise),
    head = findHead(pages),
    cells = joinLines(textLines(pages, head), pages, head);
  return {
    title: head.title,
    cols: head.cols.map((c) => c.name),
    rows: tableRows([...cells, ...mergedCells(cells, pages, head)], head.cols.length),
  };
}
