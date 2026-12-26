// Moderator: which songs changed since the last share file ("Not published yet").
import { saveJSON } from '../prefs.js';
import { S, $ } from '../state.js';
import { isOwnerPart } from '../choices.js';
import { esc } from '../lib/format.js';
import { sugKey } from '../inbox.js';

// per part: songs changed since the last share file, with what changed: {part:[{name, notes:[…]}]}
export function unpubGet() {
  let u = {};
  try {
    u = JSON.parse(localStorage.getItem('pc-unpub') || '{}') || {};
  } catch (e) {} // unreadable counts as nothing changed
  for (const p in u) u[p] = (u[p] || []).map((x) => (typeof x === 'string' ? { name: x, notes: [] } : x));
  return u;
} // older versions kept only names
export function unpubMark(part, name, note) {
  if (!part || !name || !isOwnerPart(part)) return;
  const u = unpubGet(),
    l = u[part] || [];
  let e = l.find((x) => x.name === name);
  if (!e) {
    e = { name, notes: [] };
    l.push(e);
  }
  note = note || 'your own edits';
  const had = e.notes.includes(note);
  if (!had || note !== 'your own edits') {
    if (!had) e.notes.push(note);
    u[part] = l;
    saveJSON('pc-unpub', u, 'the list of changes to share');
  }
  paintUnpub();
}
export function unpubClear(part) {
  const u = unpubGet();
  if (u[part]) {
    delete u[part];
    saveJSON('pc-unpub', u, 'the list of changes to share');
  }
  paintUnpub();
}
export function paintUnpub() {
  const u = unpubGet(),
    mine = Object.keys(u).filter((p) => S.parts.includes(p) && u[p].length),
    here = u[S.part] || [],
    el = $('#unpubNote');
  if (!el) return;
  $('#unpubDot').hidden = !mine.length || !sugKey();
  $('#unpubDot').textContent = 'Changes to share: ' + mine.join(', ');
  if (!here.length) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const songLi = (e, i) => {
    const n = e.notes.slice(0, 6);
    return (
      '<li><b>' +
      esc(e.name) +
      '</b>' +
      (n.length
        ? ': ' +
          n
            .map((x) =>
              x === 'your own edits'
                ? '<a href="#" class="own-ed" data-i="' +
                  i +
                  '" title="See what you changed, change by change">your own edits</a>'
                : esc(x),
            )
            .join('; ') +
          (e.notes.length > 6 ? '; and ' + (e.notes.length - 6) + ' more' : '')
        : '') +
      '</li>'
    );
  };
  el.innerHTML =
    '<b>Not published yet</b> in ' +
    esc(S.part) +
    ' (changed since your last share file):<ul style="margin:6px 0 6px 18px;padding:0">' +
    here.map((e, i) => songLi(e, i)).join('') +
    '</ul>Make the share file and upload it so the choir gets the changes.' +
    (mine.length > 1
      ? ' Other parts with changes: ' +
        mine
          .filter((p) => p !== S.part)
          .map(esc)
          .join(', ') +
        '.'
      : '');
}
