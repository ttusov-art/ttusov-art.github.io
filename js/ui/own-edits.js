// Moderator, "your own edits": step through what changed in a song since the last share file and put single changes back.
import { saveJSON } from '../prefs.js';
import { S, $, app, partOf } from '../state.js';
import { openLibSong } from './open-song.js';
import { draw } from './graph.js';
import { esc } from '../lib/format.js';
import { toF32, lineDiff, lyricDiff, diffCount } from '../lib/diff.js';
import { sugChanges, ownWhat } from '../lib/changes.js';
import { libGet, libListLight, libUpdate } from '../storage.js';
import { directUrl, getShared, remoteFile } from '../share.js';
import { openZip } from '../lib/zip.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { NOT_KEPT, saveReviewed } from './edits.js';
import { liveOf } from './suggest.js';
import { unpubGet, paintUnpub } from './unpublished.js';
import { sugGo, reviewDone, reviewBlocks } from './review.js';

// the published version: the copy saved when the share file was made, or else the uploaded share file (downloaded once)
async function ownPub(rec) {
  if (rec.pub && rec.pub.contour) return rec.pub;
  const sh = getShared().find((x) => x.part === partOf(rec));
  if (!sh) return null;
  const rf = await remoteFile(directUrl(sh.url));
  if (!rf) return null;
  const z = await openZip(rf),
    mb = await z.get('part-coach-backup.json');
  if (!mb) return null;
  const man = JSON.parse(await mb.text()),
    m = (man.songs || []).find((x) => x.uid && x.uid === rec.uid);
  if (!m) return { none: true };
  if (!m.files || !m.files.contour) return null;
  const c = new Float32Array(await (await z.get(m.files.contour)).arrayBuffer());
  const pub = {
    at: man.created || m.updated || Date.now(),
    contour: c,
    lyrics: (m.lyrics || []).map((l) => ({ t: l.t, text: l.text })),
    dl: true,
  };
  rec.pub = pub;
  await libUpdate(rec.id, { pub }, { quiet: true }).catch(() => {}); // only saves a download next time: it is used from memory now
  return pub;
}
async function openOwnEdits(name) {
  if (reviewBlocks()) return;
  const part = S.part,
    l0 = (await libListLight()).find((x) => x.name === name && partOf(x) === part),
    rec0 = l0 ? await libGet(l0.id) : null;
  if (!rec0) {
    setStatus('That song is not in ' + part + ' any more.', true);
    return;
  }
  busyShow('Finding your changes…');
  let pub = null;
  try {
    pub = await ownPub(rec0);
  } catch (e) {
    pub = null;
  }
  if (!pub || pub.none) {
    await busyHide(null);
    await dlg({
      title: 'Nothing to compare with',
      html:
        '<p class="kv-sub">' +
        (pub && pub.none
          ? 'This song is not in the uploaded share file yet, so all of it is new for the choir.'
          : 'There is no copy of the published version of this song on this phone yet, and the uploaded share file could not be read.') +
        ' From the next share file on, the app keeps a copy, so you can see your edits change by change.</p>',
      buttons: [{ label: 'OK', value: null, primary: true }],
    });
    return;
  }
  const ok = await openLibSong(rec0.id);
  if (!ok) {
    await busyHide(null);
    return;
  }
  const live = liveOf(),
    base = toF32(pub.contour);
  const it = { notes: lineDiff(live.contour, base, live.tt), lyrics: lyricDiff(live.lyrics, pub.lyrics || []) };
  await busyHide(null);
  if (!diffCount(it)) {
    ownClearNote(part, name);
    await dlg({
      title: 'No differences',
      html:
        '<p class="kv-sub">This song is the same as in the share file of ' +
        new Date(pub.at).toLocaleDateString() +
        '. The note is removed.</p>',
      buttons: [{ label: 'OK', value: null, primary: true }],
    });
    return;
  }
  S.sug = {
    it,
    changes: sugChanges(it),
    k: 0,
    hist: [],
    mode: 'own',
    pubAt: pub.at,
    fromDl: !!pub.dl,
    name,
    part,
    snap: { tM: Float32Array.from(S.tM), lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })), undo: S.undo.length },
  };
  if (!S.editMode) app.setEditMode(true);
  $('#sugBar').hidden = false;
  sugGo(0);
  $('.lane-wrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function ownClearNote(part, name) {
  const u = unpubGet(),
    l = u[part] || [],
    e = l.find((x) => x.name === name);
  if (!e) return;
  e.notes = e.notes.filter((n) => n !== 'your own edits');
  if (!e.notes.length) l.splice(l.indexOf(e), 1);
  u[part] = l;
  if (!l.length) delete u[part];
  saveJSON('pc-unpub', u, 'the list of changes to share');
  paintUnpub();
}
export async function ownFinish() {
  const s = S.sug,
    back = s.changes.filter((c) => c.state === 'acc');
  if (!back.length) {
    S.sug = null;
    $('#sugBar').hidden = true;
    reviewDone();
    setStatus('Done. Your edits stay as they are.');
    return;
  }
  const r = await dlg({
    title: 'Save?',
    html:
      '<p class="kv-sub">' +
      back.length +
      ' change' +
      (back.length > 1 ? 's are' : ' is') +
      ' put back to the published version:</p><div style="max-height:40vh;overflow:auto;margin-top:8px">' +
      back.map((c) => '<div class="dlg-item"><span>' + esc(ownWhat(c)) + '</span></div>').join('') +
      '</div>',
    buttons: [
      { label: 'Save', value: 'ok', primary: true },
      { label: 'Keep looking', value: null },
    ],
  });
  if (r.value !== 'ok') return;
  S.sug = null;
  $('#sugBar').hidden = true;
  let kept = true;
  if (S.cur && S.cur.libId != null)
    kept = await saveReviewed();
  reviewDone();
  if (!kept) {
    draw();
    setStatus(NOT_KEPT, true);
    return;
  }
  const rec = S.cur && S.cur.libId != null ? await libGet(S.cur.libId) : null,
    left =
      rec && rec.pub
        ? diffCount({
            notes: lineDiff(Float32Array.from(S.tM), toF32(rec.pub.contour), S.tT),
            lyrics: lyricDiff(S.lyrics, rec.pub.lyrics || []),
          })
        : 1;
  if (!left) ownClearNote(s.part, s.name);
  draw();
  setStatus(
    left
      ? 'Saved: ' + back.length + ' change' + (back.length > 1 ? 's' : '') + ' put back. Your other edits stay.'
      : 'Saved: the song is back to the published version, so there is nothing new to share for it.',
  );
}
export function initOwnEdits() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('#unpubNote .own-ed');
    if (!a) return;
    e.preventDefault();
    const here = unpubGet()[S.part] || [],
      it = here[+a.dataset.i];
    if (it) openOwnEdits(it.name);
  });
}
