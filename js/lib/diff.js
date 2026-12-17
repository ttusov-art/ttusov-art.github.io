// What changed between a member's copy of a song and the version the moderator shared. No page access.
// rec is a song record from the library: rec.base is the shared version, rec.sent the version last suggested.

export const toF32 = (x) => (x == null ? null : x instanceof Float32Array ? x : new Float32Array(x));
export function rle(a) {
  const out = [];
  for (const v of a) {
    const x = isNaN(v) ? null : Math.round(v * 100) / 100,
      L = out[out.length - 1];
    if (L && L[0] === x) L[1]++;
    else out.push([x, 1]);
  }
  return out;
}
export function unrle(r) {
  const a = [];
  for (const [v, n] of r) for (let k = 0; k < n; k++) a.push(v == null ? NaN : v);
  return Float32Array.from(a);
}
function recTimes(rec, n) {
  if (rec.tt) return toF32(rec.tt);
  const t = new Float32Array(n);
  for (let i = 0; i < n; i++) t[i] = i * rec.hop + rec.t0;
  return t;
}
export function lineDiff(base, cur, tt) {
  const n = Math.min(base.length, cur.length);
  if (n < 2) return [];
  const same = (i) => (isNaN(base[i]) && isNaN(cur[i])) || Math.abs(base[i] - cur[i]) < 0.005,
    gap = Math.max(1, Math.round(0.3 / Math.max(1e-3, (tt[n - 1] - tt[0]) / (n - 1))));
  const out = [];
  let i = 0;
  while (i < n) {
    if (same(i)) {
      i++;
      continue;
    }
    let last = i,
      j = i + 1;
    while (j < n && j - last <= gap) {
      if (!same(j)) last = j;
      j++;
    }
    out.push({
      i0: i,
      i1: last,
      t0: +tt[i].toFixed(3),
      t1: +tt[last].toFixed(3),
      old: rle(base.subarray(i, last + 1)),
      m: rle(cur.subarray(i, last + 1)),
    });
    i = last + 1;
  }
  return out;
}
// line alignment of two lists of lyric texts: same lines (longest common run), changed lines in between paired by position, the rest added / removed
export function alignLines(A, B) {
  const n = A.length,
    m = B.length,
    L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0,
    j = 0,
    ga = [],
    gb = [];
  const flush = () => {
    const k = Math.min(ga.length, gb.length);
    for (let x = 0; x < k; x++) ops.push({ op: 'chg', i: ga[x], j: gb[x] });
    ga.slice(k).forEach((a) => ops.push({ op: 'del', i: a }));
    gb.slice(k).forEach((b) => ops.push({ op: 'add', j: b }));
    ga = [];
    gb = [];
  };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      flush();
      ops.push({ op: 'same', i, j });
      i++;
      j++;
    } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) gb.push(j++);
    else ga.push(i++);
  }
  flush();
  return ops;
}
// lyric changes against the shared version: k = time (same line, new start), text (line reworded), add (new line), del (line removed)
export function lyricDiff(base, cur) {
  const out = [];
  if (!base || !cur) return out;
  for (const o of alignLines(
    base.map((l) => l.text),
    cur.map((l) => l.text),
  )) {
    if (o.op === 'same') {
      if (base[o.i].t !== cur[o.j].t)
        out.push({ k: 'time', i: o.j, bi: o.i, text: cur[o.j].text, old: base[o.i].t, t: cur[o.j].t });
    } else if (o.op === 'chg')
      out.push({
        k: 'text',
        i: o.j,
        bi: o.i,
        oldText: base[o.i].text,
        text: cur[o.j].text,
        old: base[o.i].t,
        t: cur[o.j].t,
      });
    else if (o.op === 'del') out.push({ k: 'del', bi: o.i, oldText: base[o.i].text, old: base[o.i].t });
    else out.push({ k: 'add', i: o.j, text: cur[o.j].text, t: cur[o.j].t, after: o.j > 0 ? cur[o.j - 1].text : null });
  }
  return out;
}
// changes of a song against its shared version (live = the open song's current line and lyrics)
export function songDiff(rec, live) {
  if (!rec || !rec.base) return { notes: [], lyrics: [] };
  const cur = live ? live.contour : toF32(rec.contour),
    base = toF32(rec.base.contour),
    tt = live && live.tt ? live.tt : recTimes(rec, cur.length);
  return {
    notes: lineDiff(base, cur, tt),
    lyrics: lyricDiff(rec.base.lyrics || [], live ? live.lyrics : rec.lyrics || []),
  };
}
export const diffCount = (d) => d.notes.length + d.lyrics.length;
export function hashOf(o) {
  const s = JSON.stringify(o);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
// what was already suggested is remembered (rec.sent: the song as it was when last sent); only edits made after that count as new
export function sentRec(rec) {
  return rec && rec.base && rec.sent
    ? { ...rec, base: { ...rec.base, contour: rec.sent.contour, lyrics: rec.sent.lyrics } }
    : rec;
}
export function newDiff(rec, live) {
  return songDiff(sentRec(rec), live);
}
export function hasUnsent(rec, live) {
  return diffCount(newDiff(rec, live)) > 0;
}
export function untimedEdits(d) {
  return d && d.lyrics ? d.lyrics.filter((c) => c.k !== 'del' && c.t == null).length : 0;
}
export function diffText(d) {
  const p = [];
  if (d.notes.length) p.push(d.notes.length + ' change' + (d.notes.length > 1 ? 's' : '') + ' to the notes');
  if (d.lyrics.length) p.push(d.lyrics.length + ' lyric change' + (d.lyrics.length > 1 ? 's' : ''));
  return p.join(' and ');
}
