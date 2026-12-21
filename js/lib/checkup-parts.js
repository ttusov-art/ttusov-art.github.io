// What a check-up of a song without sections can sing (3.2.26): the whole song, your loop, each bookmark, or a stretch
// of lyric lines from one to another. Pure: no page, no state; checkup.js gives it the facts.
import { fmtT } from './format.js';

const MIN_LEN = 2; // shorter than this is not worth a check-up

// The timed lyric lines in order: [{ t, text }]. Untimed or empty lines can't be chosen.
export function timedLines(lyrics) {
  return (lyrics || [])
    .filter((l) => l && l.t != null && isFinite(l.t) && String(l.text || '').trim())
    .sort((x, y) => x.t - y.t);
}

// The choices for the list, in this order: whole song, the loop (if set), the bookmarks (by time).
// loop: { a, b } or null; marks: [{ name, a, b }] with b already worked out (bookmarks.js endOf())
export function checkupChoices({ dur, loop, marks }) {
  const out = [{ key: 'all', label: 'Whole song', a: 0, b: dur, full: true }];
  const fit = (a, b) => [Math.max(0, a), Math.min(dur, b)];
  if (loop && loop.a != null && loop.b != null) {
    const [a, b] = fit(Math.min(loop.a, loop.b), Math.max(loop.a, loop.b));
    if (b - a >= MIN_LEN) out.push({ key: 'loop', label: 'Your loop', a, b, full: false });
  }
  [...(marks || [])]
    .sort((x, y) => x.a - y.a)
    .forEach((m, i) => {
      const [a, b] = fit(m.a, m.b);
      if (b - a >= MIN_LEN) out.push({ key: 'bm' + i, label: m.name || 'Bookmark ' + fmtT(m.a), a, b, full: false });
    });
  return out;
}

// Lines number from..to (both included, in either order) as one stretch: from the first line's start to where the
// line after the last one starts (or the end of the song)
export function lineStretch(lines, from, to, dur) {
  const i = Math.max(0, Math.min(from, to)),
    j = Math.min(lines.length - 1, Math.max(from, to)),
    a = lines[i].t,
    b = j + 1 < lines.length ? lines[j + 1].t : dur,
    n = j - i + 1;
  return { key: 'lines', label: n === 1 ? '“' + short(lines[i].text) + '”' : 'Lines ' + (i + 1) + '–' + (j + 1), a, b, full: false };
}

// a line in a pick list: its time and the start of its words
export const short = (text, max = 32) => {
  const t = String(text).replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1),
    sp = cut.lastIndexOf(' ');
  return (sp > max / 2 ? cut.slice(0, sp) : cut).trimEnd() + '…'; // at a space where it can, so no word is cut in two

};
export const lineLabel = (l, i) => i + 1 + '. ' + fmtT(l.t) + ' ' + short(l.text);
