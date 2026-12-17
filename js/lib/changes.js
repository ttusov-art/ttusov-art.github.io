// The single changes of a suggestion: the list in song order, how each is described, and an approver's decisions.
// No page access.
import { fmtT1 } from './format.js';
import { unrle } from './diff.js';

export function sugChanges(it) {
  const ch = it.notes
    .map((n, i) => ({ type: 'notes', ...n, vals: unrle(n.m), olds: unrle(n.old), src: ['notes', i] }))
    .concat(it.lyrics.map((l, i) => ({ type: 'lyric', ...l, t0: l.t, src: ['lyrics', i] })));
  ch.forEach((c) => {
    if (c.type === 'lyric' && !c.k) c.k = 'time';
  });
  ch.sort((a, b) => sugT(a, 1e9) - sugT(b, 1e9));
  return ch;
}
export function decOf(it, c) {
  const d = it.decisions && it.decisions[c.src[0]];
  return d && d[c.src[1]] === 'acc' ? 'acc' : 'rej';
}
export function decCount(it) {
  const d = it.decisions || {},
    a = [...(d.notes || []), ...(d.lyrics || [])];
  return { acc: a.filter((x) => x === 'acc').length, all: it.notes.length + it.lyrics.length };
}
export function sugT(c, dflt) {
  if (c.type === 'notes') return c.t0;
  const v = [c.t, c.old].filter((x) => x != null);
  return v.length ? Math.min(...v) : dflt;
} // where a change sits in the song
export function sugWhat(c) {
  if (c.type === 'notes') return 'Notes ' + fmtT1(c.t0) + '–' + fmtT1(c.t1);
  const at = (x) => (x == null ? 'untimed' : fmtT1(x));
  if (c.k === 'text')
    return (
      'Lyric text: “' +
      c.oldText +
      '” → “' +
      c.text +
      '”' +
      (c.t !== c.old ? ' (start ' + at(c.old) + ' → ' + at(c.t) + ')' : '')
    );
  if (c.k === 'add')
    return (
      'New lyric line: “' +
      c.text +
      '”' +
      (c.after ? ' after “' + c.after + '”' : ' at the start') +
      (c.t != null ? ' at ' + fmtT1(c.t) : '')
    );
  if (c.k === 'del') return 'Remove lyric line: “' + c.oldText + '”';
  return 'Lyric “' + c.text + '”: ' + at(c.old) + ' → ' + at(c.t);
}
export function ownWhat(c) {
  const at = (x) => (x == null ? 'untimed' : fmtT1(x)); // the diff runs from now to the published version, so it is told backwards here
  if (c.type === 'notes') return 'Notes changed ' + fmtT1(c.t0) + '–' + fmtT1(c.t1);
  if (c.k === 'text')
    return (
      'Lyric text: “' +
      c.text +
      '” → “' +
      c.oldText +
      '”' +
      (c.t !== c.old ? ' (start ' + at(c.t) + ' → ' + at(c.old) + ')' : '')
    );
  if (c.k === 'add') return 'You removed the lyric line “' + c.text + '”';
  if (c.k === 'del')
    return 'You added the lyric line “' + c.oldText + '”' + (c.old != null ? ' at ' + fmtT1(c.old) : '');
  return 'Lyric “' + c.text + '” moved: ' + at(c.t) + ' → ' + at(c.old);
}
