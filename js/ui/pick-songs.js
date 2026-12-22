// The window with a tick list of songs: which new songs to download, which ones to restore, which old ones to remove.
import { S, $, partOf } from '../state.js';
import { esc, fmtT, fmtMB } from '../lib/format.js';
import { hasUnsent } from '../lib/diff.js';
import { backsOf, libDel, libGet, libListLight, sortSongs } from '../storage.js';
import { keepSongs, oldSongs, setKeepSongs, songBytes } from '../choices.js';
import { dlg } from './messages.js';
import { stop } from './player.js';
import { liveOf } from './suggest.js';
import { openLibSong } from './open-song.js';
import { openWarmup } from './warmup.js';

const songs = (n) => n + ' song' + (n > 1 ? 's' : '');

// rows: [{ uid, name, note, bytes, off: starts without a tick }]; label(n, bytes): the main button, null = nothing to do yet;
// other: a second button that means "none of them". Returns the ticked uids, or null when the window was closed.
async function pickList({ title, intro, rows, label, other }) {
  const r = await dlg({
    title,
    html:
      '<p class="kv-sub">' +
      intro +
      '</p><div class="row pick-all"><button type="button" class="link-btn" data-all="1">Select all</button><button type="button" class="link-btn" data-all="0">Select none</button></div><div class="pick-list">' +
      rows
        .map(
          (x, i) =>
            '<label class="pick-song"><input type="checkbox"' +
            (x.off ? '' : ' checked') +
            ' data-i="' +
            i +
            '"><span><b>' +
            esc(x.name) +
            '</b><span class="small">' +
            esc(x.note) +
            '</span></span></label>',
        )
        .join('') +
      '</div>',
    buttons: [
      { label: '', value: 'ok', primary: true },
      other ? { label: other, value: 'none' } : { label: 'Cancel', value: null },
    ],
    onOpen: (b) => {
      const btn = $('#dlgBtns button.primary'),
        boxes = [...b.querySelectorAll('input[type=checkbox]')];
      const upd = () => {
        const on = boxes.filter((x) => x.checked).map((x) => rows[+x.dataset.i]),
          text = label(
            on.length,
            on.reduce((a, x) => a + (x.bytes || 0), 0),
          );
        btn.disabled = text == null;
        btn.textContent = text ?? 'Tick a song first';
      };
      boxes.forEach((x) => x.addEventListener('change', upd));
      b.querySelectorAll('[data-all]').forEach((x) =>
        x.addEventListener('click', () => {
          boxes.forEach((c) => (c.checked = x.dataset.all === '1'));
          upd();
        }),
      );
      upd();
      (other ? $('#dlgBtns button:not(.primary)') : btn).focus({ preventScroll: true }); // removing is never one Enter away
    },
  });
  if (r.value === 'none') return [];
  if (r.value !== 'ok') return null;
  return [...r.body.querySelectorAll('input[type=checkbox]')]
    .filter((x) => x.checked)
    .map((x) => rows[+x.dataset.i].uid);
}

// new songs from a share link (all ticked)
export function pickNew(fresh, z, man, first) {
  return pickList({
    title: first ? 'Choose your songs' : 'New songs in ' + (man.part || 'this part'),
    intro:
      (first
        ? 'Download only the songs you need now; this keeps the app small. '
        : 'The moderator added ' + (fresh.length > 1 ? fresh.length + ' songs' : 'a song') + '. ') +
      'Songs you leave out stay available under <b>Not on this phone</b> in the Songs tab.',
    rows: fresh.map((m) => {
      const bytes = songBytes(z, m, null);
      return { uid: m.uid, name: m.name, note: fmtT(m.dur || 0) + ' · ' + fmtMB(bytes), bytes };
    }),
    label: (n, bytes) => (n ? 'Download ' + songs(n) + ' (' + fmtMB(bytes) + ')' : 'Continue without them'),
  });
}

// the songs of a share file or backup to put back (all ticked)
export function pickRestore(z, man, byUid) {
  return pickList({
    title: 'Which songs to restore?',
    intro:
      'A restored song comes back exactly as it is in the file: pitch line, lyrics, timing, beat grid and backings. If it is on this device already, it is replaced and the changes you made here since then are lost. All other songs stay as they are.',
    rows: man.songs.map((m) => ({
      uid: m.uid,
      name: m.name,
      note: [
        man.part ? '' : m.part,
        fmtMB(songBytes(z, m, null)),
        byUid[m.uid] ? 'replaces the one here' : 'not here now',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    label: (n) => (n ? 'Restore ' + songs(n) : null),
  });
}

// after an update: songs that came from this link and are not in the share file any more. Returns how many were removed.
export async function offerOldSongs(man) {
  const old = oldSongs(man, await libListLight());
  if (!old.length) return 0;
  const rows = [];
  for (const x of sortSongs(old)) {
    const s = await libGet(x.id);
    if (!s) continue;
    const mine = hasUnsent(s, S.cur && S.cur.libId === s.id ? liveOf() : null),
      bytes = backsOf(s).reduce((a, b) => a + ((b.blob && b.blob.size) || 0), (s.pcm && s.pcm.byteLength) || 0);
    rows.push({
      uid: s.uid,
      id: s.id,
      name: s.name,
      note: fmtMB(bytes) + (mine ? ' · has your own edits' : ''),
      bytes,
      off: mine,
    });
  }
  if (!rows.length) return 0;
  const chosen = await pickList({
    title: 'Remove old songs?',
    intro:
      (rows.length > 1 ? 'These songs are' : 'This song is') +
      ' no longer shared in ' +
      esc(man.part) +
      '. Removing ' +
      (rows.length > 1 ? 'them' : 'it') +
      ' makes room on this phone and cannot be undone. Songs you keep stay in your list.',
    rows,
    label: (n, bytes) => (n ? 'Remove ' + songs(n) + ' (' + fmtMB(bytes) + ')' : null),
    other: rows.length > 1 ? 'Keep them all' : 'Keep it',
  });
  if (!chosen) return 0; // closed: asked again with the next check
  const kept = rows.filter((x) => !chosen.includes(x.uid)).map((x) => x.uid);
  if (kept.length) setKeepSongs([...new Set(keepSongs().concat(kept))]);
  let open = false,
    n = 0;
  for (const x of rows.filter((x) => chosen.includes(x.uid))) {
    if (S.cur && S.cur.libId === x.id) {
      open = true;
      stop();
    }
    await libDel(x.id); // not forgetSong(): when the moderator shares it again one day, it comes back
    n++;
  }
  if (open) {
    // the song on the screen is gone: open another one of this part
    const next = sortSongs((await libListLight()).filter((x) => partOf(x) === man.part))[0];
    if (next) await openLibSong(next.id, true);
    else await openWarmup(true);
  }
  return n;
}
