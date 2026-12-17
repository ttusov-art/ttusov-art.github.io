// The lyrics sheet (a table with one column per part): which column is yours, and which time belongs to which cell.
// Calculations only, no page access. A sheet is { title, cols, rows: [{ label, cells, cont }] }, lyrics are [{ text, t }].

// only letters and digits, so line breaks and punctuation do not matter when texts are compared
export const letters = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f]+/g, '');
// a cell's text without the dashes that stand for a held note at the end
export const cleanCell = (t) =>
  String(t || '')
    .replace(/\s*[—–-]{2,}\s*$/, '')
    .trim();
// sung text: not a note in brackets and not a bare number
export const isSung = (t) => !!t && !/^\(.*\)$/.test(t) && !/^\d+\.?$/.test(t);

// the sung lines of each column
export function sheetColumns(sheet) {
  return sheet.cols.map((name, k) => ({
    name,
    lines: sheet.rows.map((r) => cleanCell(r.cells[k])).filter(isSung),
  }));
}

// a part's name as voice and number: "Alto 2", "A2" and "2nd alto" are the same
function partKey(n) {
  n = String(n || '').toLowerCase();
  const num = (n.match(/\d/) || [''])[0];
  const v = /^s|sop/.test(n) ? 's' : /^a|alt/.test(n) ? 'a' : /^t|ten/.test(n) ? 't' : /^b|bas|bar/.test(n) ? 'b' : '';
  return { v, num };
}
// the column whose name fits the part best (-1 = none)
export function bestColumn(names, part) {
  const p = partKey(part);
  let best = -1,
    score = 0;
  names.forEach((name, i) => {
    const k = partKey(name);
    const sc = (k.v && k.v === p.v ? 2 : 0) + (k.num && k.num === p.num ? 1 : 0) + (!k.num && k.v === p.v ? 0.5 : 0);
    if (sc > score) {
      score = sc;
      best = i;
    }
  });
  return best;
}

// a timed line lasts until the next later one; the last line as long as its text is likely to take
function lineEnd(lyrics, i) {
  const { t, text } = lyrics[i],
    next = lyrics.slice(i + 1).find((x) => x.t != null && x.t > t);
  return next ? next.t : t + Math.min(8, Math.max(2, letters(text).length * 0.25));
}
// lyrics without a PDF: a sheet with your part only, one row per line, and the time span of each row
export function sheetFromLyrics(lyrics, part) {
  return {
    sheet: { title: '', cols: [part], rows: lyrics.map((l) => ({ label: null, cells: [l.text] })) },
    spans: lyrics.map((l, i) => (l.t == null ? null : { a: l.t, b: lineEnd(lyrics, i) })),
  };
}

// your lyric lines as one running text, with a time for every letter position
function lyricStream(lyrics) {
  let str = '';
  const lines = [];
  lyrics.forEach((L) => {
    const n = letters(L.text);
    lines.push({ s: str.length, len: n.length, t: L.t });
    str += n;
  });
  // the time of a letter position: inside a line, spread evenly up to the next timed line
  const timeAt = (c) => {
    let k = lines.findIndex((l) => c >= l.s && c < l.s + l.len);
    if (k < 0) {
      if (c < str.length || !lines.length) return null;
      k = lines.length - 1;
    }
    const l = lines[k];
    if (l.t == null) return null;
    const f = Math.max(0, Math.min(1, (c - l.s) / Math.max(1, l.len)));
    return l.t + f * (lineEnd(lyrics, k) - l.t);
  };
  return { str, timeAt };
}
// the time span { a, b } of each cell text, found one after another in the running text (null = not found or not timed)
function mapCells(cells, stream) {
  let p = 0;
  return cells.map((c) => {
    const n = letters(c);
    if (!n) return null;
    const at = stream.str.indexOf(n, p);
    if (at < 0 || at - p > 200) return null; // the text changed too much
    const a = stream.timeAt(at),
      b = stream.timeAt(at + n.length);
    p = at + n.length;
    if (a == null) return null;
    return { a, b: b == null || b <= a ? a + 4 : b };
  });
}
// which column holds your lyric lines (mine), and the time span of your cell in each row (spans, null = none)
export function sheetMap(sheet, lyrics, part) {
  const stream = lyricStream(lyrics),
    column = (k) => sheet.rows.map((r) => cleanCell(r.cells[k]));
  let mine = bestColumn(sheet.cols, part);
  // score = share of your text covered × share of the column's lines found;
  // the part's own column wins unless another clearly fits better
  if (stream.str.length) {
    const score = (k) => {
      const cells = column(k).filter(isSung);
      if (!cells.length) return 0;
      let chars = 0,
        found = 0;
      mapCells(cells, stream).forEach((sp, i) => {
        if (!sp) return;
        found++;
        chars += letters(cells[i]).length;
      });
      return Math.min(1, chars / stream.str.length) * (found / cells.length);
    };
    const sc = sheet.cols.map((n, k) => score(k));
    let best = 0;
    sc.forEach((v, k) => {
      if (v > sc[best]) best = k;
    });
    if (mine < 0 || sc[best] > (sc[mine] || 0) + 0.15) mine = best;
  }
  if (mine < 0) mine = 0;
  const own = column(mine),
    found = mapCells(own.filter(isSung), stream);
  let i = 0;
  return { mine, spans: own.map((c) => (isSung(c) ? found[i++] : null)) };
}
// the timed lyric lines inside one cell, when there are two or more, each with its own start and end
export function linesInCell(lyrics, span) {
  const L = lyrics
    .filter((l) => l.t != null && l.text && l.t >= span.a - 0.05 && l.t < span.b - 0.3)
    .sort((x, y) => x.t - y.t);
  if (L.length < 2) return null;
  return L.map((l, i) => ({ text: l.text, a: l.t, b: i + 1 < L.length ? L[i + 1].t : span.b }));
}
// the sections of the song with their start times; without a sheet: the timed lyric lines
export function sectionsOf(sheet, lyrics, part) {
  let list = [];
  if (sheet && lyrics.length) {
    const { spans } = sheetMap(sheet, lyrics, part),
      rows = sheet.rows;
    rows.forEach((r, i) => {
      if (!r.label) return;
      for (let j = i; j < rows.length && (j === i || !rows[j].label); j++) {
        if (spans[j]) {
          list.push({ label: r.label, t: spans[j].a, sec: true });
          break;
        }
      }
    });
  }
  if (!list.length) list = lyrics.filter((l) => l.t != null).map((l) => ({ label: l.text, t: l.t, sec: false }));
  return list.sort((a, b) => a.t - b.t);
}
// what kind of section a label names; it decides the colour (null = some other name)
export function sectionType(label) {
  const l = String(label || '').toLowerCase();
  if (/pre/.test(l)) return 'pre';
  if (/chor|refrain|kehr/.test(l)) return 'chorus';
  if (/verse|strophe|stro/.test(l)) return 'verse';
  if (/bridge|middle|brücke/.test(l)) return 'bridge';
  if (/intro|outro|coda|ending|end|tag/.test(l)) return 'intro';
  return null;
}
// A PDF's sheet can come out chopped into short pieces (a narrow column wraps every phrase): this joins the rows so each
// row of your part is one of your lyric lines. The PDF's own rows (rows0) are always the starting point.
export function fitRows(sheet, lyrics, part) {
  const src = sheet.rows0 || sheet.rows,
    { mine } = sheetMap({ ...sheet, rows: src }, lyrics, part);
  let str = '';
  const ends = lyrics.map((L) => (str += letters(L.text)).length);
  const out = [];
  let p = 0,
    cur = null,
    curLine = -1;
  src.forEach((r) => {
    const c = cleanCell(r.cells[mine]),
      n = isSung(c) ? letters(c) : '';
    let line = -1; // which of your lines this row's text belongs to
    if (n) {
      const at = str.indexOf(n, p);
      if (at >= 0 && at - p <= 200) {
        line = ends.findIndex((e) => at < e);
        p = at + n.length;
      }
    }
    if (cur && line >= 0 && line === curLine && !r.label) {
      // the same line as the row before: join them
      cur.cells = cur.cells.map((x, k) => [x, r.cells[k]].filter(Boolean).join(' ') || null);
      if (cur.cont || r.cont) {
        cur.cont = cur.cells.map((x, k) => !!(cur.cont && cur.cont[k] && r.cont && r.cont[k]));
        if (!cur.cont.some(Boolean)) delete cur.cont;
      }
      return;
    }
    cur = { label: r.label, cells: r.cells.slice() };
    if (r.cont) cur.cont = r.cont.slice();
    out.push(cur);
    curLine = line;
  });
  return out;
}
