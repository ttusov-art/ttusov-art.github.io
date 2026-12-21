// Share files and backups (zip): making one, and putting the songs of one into the library.
import { bookmarks, saveBookmarks } from '../bookmarks.js';
import { S, $, app, partOf } from '../state.js';
import { ensurePart, partsSave, renderLib } from './library.js';
import { blobExt, openLibSong } from './open-song.js';
import { paintSetup, setupActive, setupSave, setupSteps } from './setup-guide.js';
import { stop } from './player.js';
import { fmtT, fmtMB, esc } from '../lib/format.js';
import { toF32, hasUnsent } from '../lib/diff.js';
import { zipBlob, openZip } from '../lib/zip.js';
import {
  libGet,
  libListLight,
  newUid,
  libMeta,
  metaChanged,
  libPutRaw,
  libChange,
  sortSongs,
  saveSongOrder,
  backsOf,
} from '../storage.js';
import { dlg } from './messages.js';
import { reviewBlocks } from './review.js';
import { flushEdits } from './edits.js';
import { liveOf, markPublished, postSuggestion, askUnsent } from './suggest.js';
import { unpubClear } from './unpublished.js';
import {
  ownerParts,
  isOwnerPart,
  delSongs,
  setDelSongs,
  skipGet,
  skipSave,
  isSkipped,
  songBytes,
  skipDeleted,
  restoreBacks,
  wasDeleted,
  wantsBacksBack,
  memberBase,
} from '../choices.js';

export const f32buf = (a) => (a ? (a instanceof ArrayBuffer ? a : Float32Array.from(a).buffer) : null);
export async function backupLibrary(fixedName, btn0, txt0) {
  const btn = btn0 || $('#shareMake'),
    txt = txt0 || $('#shareText');
  btn.disabled = true;
  try {
    await flushEdits(); // the edit made just now belongs in the file
    const sharePart = fixedName ? S.part : null;
    const songs = (await libListLight()).filter((x) => !sharePart || partOf(x) === sharePart); // read in full one at a time below
    if (!songs.length) {
      txt.textContent = sharePart ? 'There are no songs in ' + sharePart + ' yet.' : 'The library is empty.';
      return;
    }
    const entries = [],
      man = { app: 'part-coach', version: 1, created: Date.now(), part: sharePart, songs: [] };
    for (const s0 of songs) {
      let s = await libGet(s0.id);
      if (!s) continue;
      if (!s.uid) {
        const uid = newUid();
        s.uid = uid;
        await libChange(s.id, (r) => {
          r.uid = uid;
        });
      }
      s0.uid = s.uid;
      const dir = 'songs/' + s.uid + '/',
        m = {
          uid: s.uid,
          part: partOf(s),
          beat: s.beat || null,
          musicKey: s.musicKey || null,
          view: s.view || null,
          sheet: s.sheet || null,
          name: s.name,
          created: s.created,
          updated: s.updated || s.created,
          ord: s.ord,
          dur: s.dur,
          sr: s.sr,
          hop: s.hop,
          t0: s.t0,
          backSel: s.backSel,
          lyrics: s.lyrics || [],
          files: {},
        };
      entries.push({ name: dir + 'vocals.pcm', data: new Blob([s.pcm]) });
      m.files.pcm = dir + 'vocals.pcm'; // a Blob, so the browser can keep it out of memory
      if (s.contour) {
        entries.push({ name: dir + 'contour.f32', data: f32buf(s.contour) });
        m.files.contour = dir + 'contour.f32';
      }
      if (s.contourOrig) {
        entries.push({ name: dir + 'contour-original.f32', data: f32buf(s.contourOrig) });
        m.files.contourOrig = dir + 'contour-original.f32';
      }
      if (s.tt) {
        entries.push({ name: dir + 'times.f32', data: f32buf(s.tt) });
        m.files.tt = dir + 'times.f32';
      }
      m.backs = backsOf(s).map((b, i) => {
        const f = dir + 'backing' + i + '.' + blobExt(b.blob, b.name);
        entries.push({ name: f, data: b.blob });
        return { name: b.name, sep: !!b.sep, type: b.blob.type || '', size: b.blob.size, file: f };
      });
      man.songs.push(m);
      if (sharePart) {
        // what the choir gets: "your own edits" are compared with it
        const pub = s.contour && {
          at: man.created,
          contour: Float32Array.from(toF32(s.contour)),
          lyrics: (s.lyrics || []).map((l) => ({ t: l.t, text: l.text })),
        };
        await libChange(s.id, (r) => {
          if (pub) r.pub = pub;
          // you make the share file: these songs are yours
          delete r.base;
          delete r.sentHash;
          delete r.sent;
        });
      }
    }
    if (sharePart) man.order = sortSongs(songs.slice()).map((x) => x.uid);
    else man.bookmarks = bookmarks(); // a whole-library backup (for moving to another browser or phone) also keeps your bookmarks; share files never do   // the running order (uids were filled in above)
    if (sharePart) {
      try {
        const o = ownerParts();
        if (!o.includes(sharePart)) {
          o.push(sharePart);
          localStorage.setItem('pc-owner-parts', JSON.stringify(o));
        }
      } catch (e) {}
    }
    entries.unshift({ name: 'part-coach-backup.json', data: new TextEncoder().encode(JSON.stringify(man)) });
    const zip = await zipBlob(entries, (p) => {
      txt.textContent = 'Preparing the backup… ' + Math.round(p * 100) + '%';
    });
    const d = new Date(),
      name =
        fixedName ||
        'Part Coach library ' +
          d.getFullYear() +
          '-' +
          String(d.getMonth() + 1).padStart(2, '0') +
          '-' +
          String(d.getDate()).padStart(2, '0') +
          '.zip';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(zip);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 5000);
    if (sharePart) unpubClear(sharePart);
    txt.textContent =
      'Saved ' +
      name +
      ' (' +
      fmtMB(zip.size) +
      ', ' +
      songs.length +
      ' song' +
      (songs.length > 1 ? 's' : '') +
      ') to your downloads.' +
      (sharePart
        ? " Now upload it to Dropbox and replace the old file of the same name, so the choir's link stays the same."
        : '');
    if (
      sharePart &&
      setupActive() &&
      (S.curPart || S.part) === sharePart &&
      !setupSteps().some((x) => !x.done)
    ) {
      S.setup.shared = true;
      setupSave();
      paintSetup();
    } // guide finished: stop pulsing
  } catch (err) {
    txt.textContent = 'Backup failed: ' + ((err && err.message) || 'unknown error') + '.';
  } finally {
    btn.disabled = false;
  }
}
export function neededBytes(z, man, byUid, want) {
  let need = 0;
  want = want || ((u) => !isSkipped(u));
  for (const m of man.songs) {
    const cur = byUid[m.uid];
    if (!cur && (skipDeleted(m, man) || !want(m.uid))) continue;
    if (
      cur &&
      !wantsBacksBack(cur, m) &&
      (memberBase(cur, man.part) ? cur.base.updated : cur.updated || cur.created) >= (m.updated || m.created)
    )
      continue;
    const samePcm = cur && cur.pcm && cur.sr === m.sr && Math.abs((cur.dur || 0) - (m.dur || 0)) < 0.01;
    if (!samePcm) need += z.size(m.files.pcm);
    for (const f of [m.files.contour, m.files.contourOrig, m.files.tt]) if (f) need += z.size(f);
    const old = cur ? backsOf(cur) : [];
    for (const b of m.backs || [])
      if (
        !(!restoreBacks() && wasDeleted(cur, b)) &&
        !old.find((o) => o.name === b.name && !!o.sep === !!b.sep && (b.size == null || o.blob.size === b.size))
      )
        need += z.size(b.file);
  }
  return need;
}
export async function restoreLibrary(file, out, askBig, force, opts) {
  // force: every song in the file replaces the one here (the moderator's restore)
  const txt = out || $('#status');
  if (reviewBlocks()) {
    if (out) txt.textContent = 'Finish the open review first.';
    return false;
  }
  await flushEdits();
  txt.textContent = 'Reading ' + (out && out.id === 'status' ? 'the update' : file.name || 'the library') + '…';
  try {
    const z = await openZip(file),
      mb = await z.get('part-coach-backup.json');
    if (!mb) throw new Error('this is not a Part Coach backup file');
    const man = JSON.parse(await mb.text());
    if (man.app !== 'part-coach') throw new Error('this is not a Part Coach backup file');
    if (!man.part && Array.isArray(man.bookmarks) && man.bookmarks.length) {
      const l = bookmarks(),
        have = new Set(l.map((b) => b.id));
      man.bookmarks.forEach((b) => {
        if (b && b.id && !have.has(b.id)) l.push(b);
      });
      saveBookmarks(l);
    } // bookmarks from a whole-library backup
    const existing = await libListLight(),
      byUid = {};
    existing.forEach((s) => {
      if (s.uid) byUid[s.uid] = s;
    }); // light list; each song is read in full only when it is replaced
    const shared = !!out && !!man.part && !isOwnerPart(man.part),
      verOf = (c) => (c ? (c.base && shared ? c.base.updated : c.updated || c.created) : 0);
    if (shared) {
      // songs with edits not sent yet that this update would replace: ask first
      const conf = [];
      for (let k = 0; k < man.songs.length; k++) {
        const l = byUid[man.songs[k].uid];
        if (!(l && l.base && (man.songs[k].updated || man.songs[k].created) > l.base.updated)) continue;
        const c = await libGet(l.id);
        if (c && hasUnsent(c, S.cur && S.cur.libId === c.id ? liveOf() : null)) conf.push(c);
      }
      if (conf.length) {
        const ch = await askUnsent(conf);
        if (ch === 'later') {
          txt.textContent = 'Update postponed. Send or discard your edits, then tap Update again.';
          return false;
        }
        if (ch === 'send') {
          const left = [];
          let why = '';
          for (const c of conf) {
            try {
              if ((await postSuggestion(c, S.cur && S.cur.libId === c.id ? liveOf() : null)) === 'nourl')
                throw new Error('suggestions are not set up');
            } catch (e) {
              left.push(c.name);
              why = e.message;
            }
          }
          if (left.length) {
            txt.textContent =
              'Not updated, your edits are still here: ' +
              left.join(', ') +
              ' could not be sent (' +
              why +
              '). Tap Update to try again, or choose Discard my edits there.';
            return false;
          }
        }
      }
    } // never replace edits that did not arrive
    // new songs from a share link: choose which ones to download (the rest are listed under "Not on this phone")
    let only = opts && opts.only ? opts.only : null,
      skipNew = [];
    if (shared && !force && !only) {
      const fresh = man.songs.filter((m) => !byUid[m.uid] && !skipDeleted(m, man) && !isSkipped(m.uid));
      if (fresh.length) {
        const first = !existing.some((x) => partOf(x) === man.part),
          pick = await pickSongs(fresh, z, man, first);
        if (pick === null) {
          txt.textContent = 'Nothing downloaded. Tap again when you want to choose your songs.';
          return false;
        }
        only = new Set(pick);
        skipNew = fresh.filter((m) => !only.has(m.uid));
      }
    }
    const want = only ? (u) => only.has(u) : null;
    if (askBig) {
      // how much this will download: only new audio and changed edits
      const need = neededBytes(z, man, byUid, want || undefined);
      if (!(await app.okToDownload(need))) {
        txt.textContent = 'Download cancelled. Tap again when you are on Wi-Fi, or to download anyway.';
        return false;
      }
    }
    let added = 0,
      updated = 0,
      skipped = 0,
      i = 0;
    const updIds = [];
    for (const m of man.songs) {
      i++;
      txt.textContent = 'Restoring song ' + i + ' of ' + man.songs.length + '…';
      const cur = byUid[m.uid] ? await libGet(byUid[m.uid].id) : undefined;
      if (!cur && shared && skipDeleted(m, man)) continue; // you deleted it and restoring is off
      if (!cur && shared && !force && (only ? !only.has(m.uid) : isSkipped(m.uid))) continue; // not chosen for this phone
      if (cur && !force && !wantsBacksBack(cur, m) && verOf(cur) >= (m.updated || m.created)) {
        skipped++;
        if (shared && !cur.base) {
          // shared before this version: remember the shared version now (from the file if you edited it since)
          const same = (cur.updated || cur.created) === (m.updated || m.created),
            c0 = same
              ? toF32(cur.contour)
              : m.files.contour
                ? new Float32Array(await (await z.get(m.files.contour)).arrayBuffer())
                : null;
          if (c0) {
            const base = {
              updated: m.updated || m.created,
              contour: Float32Array.from(c0),
              lyrics: (same ? cur.lyrics : m.lyrics || []).map((l) => ({ t: l.t, text: l.text })),
            };
            await libChange(cur.id, (r) => {
              r.base = base;
            });
          }
        }
        continue;
      }
      const rd = async (f) => (f ? await (await z.get(f)).arrayBuffer() : null);
      const samePcm = cur && cur.pcm && cur.sr === m.sr && Math.abs((cur.dur || 0) - (m.dur || 0)) < 0.01;
      const part = m.part || man.part || (cur && cur.part) || S.part;
      ensurePart(part);
      const rec = {
        uid: m.uid,
        part,
        beat: m.beat || null,
        musicKey: m.musicKey || null,
        view: m.view || null,
        sheet: m.sheet || null,
        name: m.name,
        created: m.created,
        updated: m.updated || m.created,
        dur: m.dur,
        sr: m.sr,
        lyrics: m.lyrics || [],
        pcm: samePcm ? cur.pcm : await rd(m.files.pcm),
      };
      if (m.hop != null) rec.hop = m.hop;
      if (m.t0 != null) rec.t0 = m.t0;
      {
        const o = cur ? cur.ord : m.ord;
        if (o != null) rec.ord = o;
      }
      const c = await rd(m.files.contour);
      if (c) rec.contour = new Float32Array(c);
      const co = await rd(m.files.contourOrig);
      if (co) rec.contourOrig = new Float32Array(co);
      const tt = await rd(m.files.tt);
      if (tt) rec.tt = new Float32Array(tt);
      rec.backs = [];
      const old = cur ? backsOf(cur) : [];
      for (const b of m.backs || []) {
        if (!force && !restoreBacks() && wasDeleted(cur, b)) continue;
        const keep = old.find(
          (o) => o.name === b.name && !!o.sep === !!b.sep && (b.size == null || o.blob.size === b.size),
        );
        if (keep) {
          rec.backs.push({ name: b.name, sep: !!b.sep, blob: keep.blob });
          continue;
        }
        const bl = await z.get(b.file);
        if (bl)
          rec.backs.push({
            name: b.name,
            sep: !!b.sep,
            blob: new Blob([await bl.arrayBuffer()], { type: b.type || 'audio/mpeg' }),
          });
      }
      rec.backSel = rec.backs.length ? Math.max(0, Math.min(rec.backs.length - 1, m.backSel || 0)) : -1;
      if (cur && cur.delBacks && !restoreBacks() && !force) rec.delBacks = cur.delBacks; // keep remembering what you deleted
      if (cur) rec.id = cur.id;
      if (cur && !force && verOf(cur) >= (m.updated || m.created)) {
        // nothing newer in the file, only a backing is missing here: bring that back and leave the rest (your edits) alone
        const own = old.filter((o) => !rec.backs.some((b) => b.name === o.name && b.sep === !!o.sep));
        await libChange(cur.id, (r) => {
          delete r.delBacks;
          r.backs = rec.backs.concat(own);
          r.backSel = rec.backSel;
        });
        updated++;
        updIds.push(cur.id);
        continue;
      }
      if (shared && rec.contour)
        rec.base = {
          updated: rec.updated,
          contour: Float32Array.from(rec.contour),
          lyrics: rec.lyrics.map((l) => ({ t: l.t, text: l.text })),
        }; // the shared version: suggestions are made against it
      await libPutRaw(rec);
      if (shared) markPublished(m.uid);
      if (cur) {
        updated++;
        updIds.push(cur.id);
      } else {
        added++;
        const dl = delSongs();
        if (dl.includes(m.uid)) setDelSongs(dl.filter((u) => u !== m.uid));
      }
    }
    if (shared && !force) {
      const sk = skipGet();
      let ch = false;
      for (const m of skipNew) {
        sk[m.uid] = { part: m.part || man.part, name: m.name, dur: m.dur, size: songBytes(z, m, null) };
        ch = true;
      }
      for (const m of man.songs) {
        if (sk[m.uid] && byUid[m.uid] === undefined && only && only.has(m.uid)) {
          delete sk[m.uid];
          ch = true;
        } else if (sk[m.uid] && sk[m.uid].name !== m.name) {
          sk[m.uid].name = m.name;
          ch = true;
        }
      }
      for (const u of Object.keys(sk))
        if (sk[u].part === man.part && !man.songs.some((m) => m.uid === u)) {
          delete sk[u];
          ch = true;
        } // no longer shared
      if (ch) skipSave(sk);
    }
    let reordered = false;
    if (Array.isArray(man.order) && man.order.length) {
      // the sharer's running order
      const all = await libListLight(),
        part = man.part,
        mine = sortSongs(all.filter((x) => partOf(x) === part)),
        byU = {};
      mine.forEach((x) => {
        if (x.uid) byU[x.uid] = x;
      });
      const ordered = man.order.map((u) => byU[u]).filter(Boolean),
        rest = mine.filter((x) => !ordered.includes(x));
      const next = rest.concat(ordered);
      if (next.some((x, k) => x.ord !== k)) {
        reordered = next.some((x, k) => x !== mine[k]);
        await saveSongOrder(next);
      }
    } // only a real change of order is reported
    if (man.part && out) {
      S.part = man.part;
      partsSave();
    }
    metaChanged();
    await libMeta();
    await renderLib();
    if (S.cur && updIds.includes(S.cur.libId)) {
      if (S.playing) stop();
      const ed = S.editMode;
      await openLibSong(S.cur.libId, true);
      if (ed) app.setEditMode(true);
    } // the open song was replaced: show the new version (never save the old one over it)
    const parts = [];
    if (added) parts.push(added + ' added');
    if (updated) parts.push(updated + ' updated');
    if (reordered && !added) parts.push('song order updated');
    if (skipped) parts.push(skipped + ' already up to date');
    if (skipNew.length) parts.push(skipNew.length + ' left out (see Not on this phone)');
    txt.textContent =
      (out ? 'Done: ' : 'Restore finished: ') +
      (parts.join(', ') || 'nothing to restore') +
      '.' +
      (out && out.id !== 'status' && (added || updated) ? ' Tap Practise next to a song to open it.' : '');
    return man.part || true;
  } catch (err) {
    txt.textContent =
      (out ? 'Could not add the songs: ' : 'Restore failed: ') + ((err && err.message) || 'unknown error') + '.';
    return false;
  }
}
// choose songs from a share link (all ticked); returns the chosen uids, or null when cancelled
async function pickSongs(fresh, z, man, first) {
  const rows = fresh
    .map(
      (m, i) =>
        '<label class="pick-song"><input type="checkbox" checked data-i="' +
        i +
        '"><span><b>' +
        esc(m.name) +
        '</b><span class="small">' +
        fmtT(m.dur || 0) +
        ' · ' +
        fmtMB(songBytes(z, m, null)) +
        '</span></span></label>',
    )
    .join('');
  const part = man.part || 'this part';
  const r = await dlg({
    title: first ? 'Choose your songs' : 'New songs in ' + part,
    html:
      '<p class="kv-sub">' +
      (first
        ? 'Download only the songs you need now; this keeps the app small. '
        : 'The moderator added ' + (fresh.length > 1 ? fresh.length + ' songs' : 'a song') + '. ') +
      'Songs you leave out stay available under <b>Not on this phone</b> in the Song library.</p>' +
      '<div class="row pick-all"><button type="button" class="link-btn" data-all="1">Select all</button><button type="button" class="link-btn" data-all="0">Select none</button></div><div class="pick-list">' +
      rows +
      '</div>',
    buttons: [
      { label: 'Download', value: 'ok', primary: true },
      { label: 'Cancel', value: null },
    ],
    onOpen: (b) => {
      const btn = $('#dlgBtns button.primary'),
        boxes = [...b.querySelectorAll('input[type=checkbox]')];
      const upd = () => {
        const sel = boxes.filter((x) => x.checked),
          mb = sel.reduce((a, x) => a + songBytes(z, fresh[+x.dataset.i], null), 0);
        btn.textContent = sel.length
          ? 'Download ' + sel.length + ' song' + (sel.length > 1 ? 's' : '') + ' (' + fmtMB(mb) + ')'
          : 'Continue without them';
      };
      boxes.forEach((x) => x.addEventListener('change', upd));
      b.querySelectorAll('[data-all]').forEach((x) =>
        x.addEventListener('click', () => {
          boxes.forEach((c) => (c.checked = x.dataset.all === '1'));
          upd();
        }),
      );
      upd();
      btn.focus({ preventScroll: true });
    },
  });
  if (r.value !== 'ok') return null;
  return [...r.body.querySelectorAll('input[type=checkbox]')]
    .filter((x) => x.checked)
    .map((x) => fresh[+x.dataset.i].uid);
}
