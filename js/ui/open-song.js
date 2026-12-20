// Opening a song from the library, and its backings: choosing one, saving it to downloads, deleting it.
// Anything that opens a song goes through openLibSong(): it asks reviewBlocks() and leaveEditor() first (both can say no),
// shows "Loading…" while it works, and returns true when the song is open.
// What it still needs from index.html (setTarget, songReady, updateDur) it calls through app.
import { S, $, app, partOf } from '../state.js';
import { save } from '../prefs.js';
import { backsOf, libChange, libGet, libSetBacks, metaNow } from '../storage.js';
import { decode, ensureCtx, normalize } from '../sound.js';
import { RT } from '../mic.js';
import { setStatus } from './messages.js';
import { reviewBlocks } from './review.js';
import { flushEdits, leaveEditor } from './edits.js';
import { closeScreen } from './modes.js';
import { chooseSongHintOff } from './share-links.js';
import { stopPractice } from './practice.js';
import { stop, updateTime } from './player.js';
import { scheduleKeyDetect } from './key-view.js';
import { renderLib } from './library.js';
import { setTarget } from './note-editor.js';

// the backing list: shown only for a library song that has backings
export function renderBackPick() {
  const show = S.cur.libId != null && S.curBacks.length > 0;
  const sel = $('#backSel');
  $('#backPick').hidden = !show;
  if (!show) return;
  sel.innerHTML = '';
  S.curBacks.forEach((b, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = b.name + (b.sep ? ' · separated in the app' : '');
    if (i === S.curBackSel) o.selected = true;
    sel.appendChild(o);
  });
  if (S.curBackSel < 0) {
    const o = document.createElement('option');
    o.value = '-1';
    o.textContent = '(none playing)';
    o.selected = true;
    sel.prepend(o);
  }
}

export async function useBacking(i) {
  const b = S.curBacks[i];
  if (!b) return;
  stop();
  setStatus('Opening ' + b.name + '…');
  try {
    S.backBuf = await decode(await b.blob.arrayBuffer());
    S.curBackBlob = b.blob;
    S.curBackSel = i;
    // a key the app found by itself may differ with the new backing: find it again
    if (S.mkey && S.mkey.auto) {
      S.mkey = null;
      setTimeout(() => scheduleKeyDetect(false), 400);
    }
    normalize();
    S.stretch = null;
    S.stretchHQ = null;
    app.updateDur();
    updateTime();
    $('#backName').textContent = b.name + ' (from library)';
    $('#backClear').hidden = false;
    renderBackPick();
    if (S.cur.libId != null) libSetBacks(S.cur.libId, S.curBacks, i).catch(() => {});
    setStatus('Backing: ' + b.name + '.');
  } catch (e) {
    setStatus('Could not open this backing.', true);
  }
}

// the file ending for a backing: from its type, else from its name, else mp3
export function blobExt(b, name) {
  const t = (b.type || '').toLowerCase();
  if (t.includes('mpeg')) return 'mp3';
  if (t.includes('wav')) return 'wav';
  if (t.includes('ogg')) return 'ogg';
  if (t.includes('mp4') || t.includes('aac') || t.includes('m4a')) return 'm4a';
  const m = (b.name || name || '').match(/\.([a-z0-9]{2,4})$/i);
  return m ? m[1] : 'mp3';
}

function saveBacking() {
  const b = S.curBacks[S.curBackSel];
  if (!b) return;
  const name = (b.name.replace(/\.[a-z0-9]{2,4}$/i, '') + '.' + blobExt(b.blob, b.name)).replace(/[\\/:*?"<>|]/g, '');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b.blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 3000);
  setStatus('Saved ' + name + ' to your downloads.');
}

// two taps: the first one only asks
async function deleteBacking(btn) {
  const i = S.curBackSel;
  if (i < 0 || !S.curBacks[i]) return;
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Tap again to delete';
    setTimeout(() => {
      delete btn.dataset.armed;
      btn.textContent = 'Delete';
    }, 4000);
    return;
  }
  delete btn.dataset.armed;
  btn.textContent = 'Delete';
  const gb = S.curBacks[i];
  const gone = gb.name;
  S.curBacks = S.curBacks.filter((_, k) => k !== i);
  // the song remembers what was deleted, so an update from the moderator does not bring it back
  await libChange(S.cur.libId, (r) => {
    const d = (r.delBacks || []).filter((x) => !(x.name === gb.name && !!x.sep === !!gb.sep));
    d.push({ name: gb.name, sep: !!gb.sep, size: gb.blob ? gb.blob.size : null });
    r.delBacks = d;
  });
  if (S.curBacks.length) {
    await libSetBacks(S.cur.libId, S.curBacks, 0);
    await useBacking(0);
  } else {
    await libSetBacks(S.cur.libId, [], -1);
    stop();
    S.backBuf = null;
    S.curBackBlob = null;
    S.curBackSel = -1;
    S.stretch = null;
    S.stretchHQ = null;
    $('#backName').textContent = 'None loaded.';
    $('#backClear').hidden = true;
    app.updateDur();
    updateTime();
    renderBackPick();
  }
  renderLib();
  setStatus('Deleted ' + gone + ' from this song.');
}

// the open song's name in the library, or null (a song from a file, the warm-up)
export function curSongName() {
  const m = metaNow() && S.cur && metaNow().find((x) => x.id === S.cur.libId);
  return m ? m.name : null;
}

// "Loading…" while a song opens: on the pitch lane and on the Choose song button
function songLoading(on, name) {
  const ov = $('#laneLoading');
  const gp = $('#guidePick');
  ov.hidden = !on;
  if (on) ov.textContent = 'Loading' + (name ? ' ' + name : '') + '…';
  const tn = [...gp.childNodes].find((n) => n.nodeType === 3);
  if (tn) tn.textContent = on ? 'Loading… ' : 'Choose song';
  gp.disabled = on;
}

// auto: opened by the app itself (the last song at the start, after an update): quiet when it fails
export async function openLibSong(id, auto) {
  if (reviewBlocks()) return false;
  // auto with the same song: only loaded again after an update
  if (!(auto && S.cur && S.cur.libId === id) && !(await leaveEditor('changing songs'))) return false;
  closeScreen(); // chosen from the Songs screen: show the song
  chooseSongHintOff();
  if (S.prac && !S.prac.busy) stopPractice(true); // you chose another song: the practice playthrough ends
  const mi = metaNow() && metaNow().find((x) => x.id === id);
  songLoading(true, mi && mi.name);
  try {
    return await openLibSongInner(id, auto);
  } finally {
    songLoading(false);
  }
}

async function openLibSongInner(id, auto) {
  stop();
  setStatus(auto ? 'Opening your last song…' : 'Opening from the library…');
  try {
    await flushEdits(); // an edit made just now is stored first, also when the same song is opened again
    const s = await libGet(id);
    if (!s) throw new Error('song not found');
    // the vocals are stored as 16-bit numbers
    const pcm = new Int16Array(s.pcm);
    const f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    ensureCtx();
    const buf = new AudioBuffer({ numberOfChannels: 1, length: f.length, sampleRate: s.sr });
    buf.copyToChannel(f, 0);
    const mm = new Float32Array(s.contour);
    let tt;
    if (s.tt) tt = new Float32Array(s.tt);
    else {
      tt = new Float32Array(mm.length);
      for (let i = 0; i < mm.length; i++) tt[i] = i * s.hop + s.t0;
    }
    S.guideBuf = buf;
    S.backBuf = null;
    S.curBackBlob = null;
    $('#backName').textContent = 'None loaded.';
    $('#backClear').hidden = true;
    S.curBacks = backsOf(s).slice();
    S.curBackSel = S.curBacks.length ? Math.max(0, Math.min(S.curBacks.length - 1, s.backSel == null ? 0 : s.backSel)) : -1;
    if (S.curBackSel >= 0) {
      const bk = S.curBacks[S.curBackSel];
      try {
        setStatus('Opening the backing track…');
        S.backBuf = await decode(await bk.blob.arrayBuffer());
        S.curBackBlob = bk.blob;
        $('#backName').textContent = bk.name + ' (from library)';
        $('#backClear').hidden = false;
      } catch (e) {
        S.backBuf = null;
      }
    }
    S.cur = { libId: id, fromFile: false };
    S.curUid = s.uid || '';
    S.curPart = partOf(s);
    RT.cm = null;
    S.sheet = s.sheet || null;
    S.beat = s.beat ? { ...s.beat } : null;
    S.pendingKey = s.musicKey ? { ...s.musicKey } : null;
    S.beatTok++;
    renderBackPick();
    $('#addLib').hidden = true;
    S.lyrics = Array.isArray(s.lyrics) ? s.lyrics.map((l) => ({ t: l.t, text: l.text })) : [];
    setTarget(tt, mm, s.contourOrig);
    if (s.view && s.view.hi > s.view.lo) {
      S.view = { lo: s.view.lo, hi: s.view.hi };
      S.viewManual = true;
    }
    S.openRec = s;
    app.songReady(s.name, s.name + ' (vocals, from library)');
    setStatus(
      (auto ? 'Opened your last song, ' + s.name + '. ' : '') +
        (S.backBuf
          ? 'Ready with vocals and backing. Press Play.'
          : 'Ready. The vocals are the guide. Load a backing track and it will be kept with this song.'),
    );
    save('pc-last', String(id), 'which song was open last');
    if (!auto) window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  } catch (err) {
    if (!auto) setStatus('Could not open this song: ' + ((err && err.message) || 'unknown error') + '.', true);
    return false;
  }
}

export function initOpenSong() {
  $('#backSel').addEventListener('change', (e) => {
    const i = +e.target.value;
    if (i >= 0) useBacking(i);
  });
  $('#backSave').addEventListener('click', saveBacking);
  $('#backDel').addEventListener('click', (e) => deleteBacking(e.currentTarget));
}
