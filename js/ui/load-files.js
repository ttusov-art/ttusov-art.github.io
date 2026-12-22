// Loading a song from files: a vocals file or a Nail the Pitch session (.ntpsession) as the guide, a backing file,
// Remove (the backing), and Add to library for a song that came from files.
// A backing loaded for a library song is kept with it (libAddBacking); a song from files has S.cur.fromFile.
// What it still needs from index.html (pitchLineOf, rangeKey, setTarget, updateDur) it calls through app.
import { S, $, app } from '../state.js';
import { libAddBacking, libPut, libSetBacks } from '../storage.js';
import { decode, normalize } from '../sound.js';
import { RT } from '../mic.js';
import { LIB_SR, encodeMp3, toInt16 } from '../encode.js';
import { readZip } from '../lib/zip.js';
import { setStatus } from './messages.js';
import { reviewBlocks } from './review.js';
import { leaveEditor } from './edits.js';
import { closeScreen } from './modes.js';
import { draw } from './graph.js';
import { resetRun, stop, updateTime, setPlayLbl } from './player.js';
import { updateLoopUI } from './loop.js';
import { renderBackPick } from './open-song.js';
import { renderLib } from './library.js';

import { unpubMark } from './unpublished.js';
import { scheduleBeatDetect } from './beat-editor.js';
import { renderKeyBtn, scheduleKeyDetect } from './key-view.js';
import { checkupEnd } from './checkup.js';
import { paintRibbon } from './bookmarks.js';
import { closeSheet, renderSheetBtns } from './sheet.js';
import { forgetPdf } from './sheet-pdf.js';
import { renderLyrics } from './lyric-editor.js';
import { renderTakes } from './takes.js';
import { pitchLineOf, rangeKey } from '../ranges.js';
import { setTarget } from './note-editor.js';

const NTP_LAG = 0.08; // Nail the Pitch pitch values trail the audio by ~80 ms

async function loadGuide(file) {
  if (reviewBlocks() || !(await leaveEditor('changing songs'))) return;
  closeScreen(); // chosen from the Songs screen: show the song
  stop();
  setStatus('Loading ' + file.name + '…');
  try {
    const ab = await file.arrayBuffer();
    const head = new Uint8Array(ab, 0, 4);
    if (head[0] === 0x50 && head[1] === 0x4b) {
      // a .ntpsession is a zip: manifest.json with the pitch line, and the recording
      const files = await readZip(ab);
      const man = JSON.parse(new TextDecoder().decode(files['manifest.json']));
      if (!man.pitchData || !man.timestamps) throw new Error('no pitch data in this session');
      const n = man.pitchData.length;
      const tt = new Float32Array(n);
      const mm = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        tt[i] = man.timestamps[i] - NTP_LAG;
        const v = man.pitchData[i];
        mm[i] = v > 0 ? v + 21 : NaN;
      }
      const rec = files[man.recording || 'recording.wav'];
      S.guideBuf = rec ? await decode(rec.buffer.slice(rec.byteOffset, rec.byteOffset + rec.byteLength)) : null;
      setTarget(tt, mm);
    } else {
      const buf = await decode(ab);
      S.guideBuf = buf;
      const pl = await pitchLineOf(buf, (p) => setStatus('Finding the pitch line… ' + Math.round(p * 100) + '%'), rangeKey(S.part));
      setTarget(pl.tt, pl.mm);
    }
    normalize();
    S.stretch = null;
    S.stretchHQ = null;
    S.beat = null;
    S.beatTok++;
    S.mkey = null;
    S.mkeyTok++;
    renderKeyBtn();
    S.cur = { libId: null, fromFile: true };
    setPlayLbl(); // after a warm-up: a song is recorded again (3.5.3)
    S.curPart = S.part;
    RT.cm = null;
    S.sheet = null;
    S.curBacks = [];
    S.curBackSel = -1;
    renderBackPick();
    $('#addLib').hidden = false;
    S.lyrics = [];
    checkupEnd();
    paintRibbon();
    renderSheetBtns();
    closeSheet();
    forgetPdf();
    S.lyrTextHist = [];
    renderLyrics(true);
    $('#songName').textContent = file.name.replace(/\.(ntpsession|mp3|m4a|wav|ogg)$/i, '').replace(/_/g, ' ');
    renderTakes();
    $('#guideName').textContent = file.name;
    app.updateDur();
    resetRun(true);
    S.pos = 0;
    S.loop.a = S.loop.b = null;
    S.loop.on = false;
    S.passes = [];
    S.tPasses = [];
    S.ghost = [];
    updateLoopUI();
    draw();
    updateTime();
    setStatus(S.backBuf ? 'Ready. Press Play and sing along.' : 'Ready. Load the backing track too if you have it, then press Play.');
  } catch (err) {
    setStatus('Could not load this file: ' + ((err && err.message) || 'unknown error') + '.', true);
  }
}

async function loadBack(file) {
  stop();
  setStatus('Loading ' + file.name + '…');
  try {
    S.backBuf = await decode(await file.arrayBuffer());
    // a beat or key the app found by itself may differ with the new backing: find them again
    if (!S.beat || S.beat.auto) {
      S.beat = null;
      setTimeout(() => scheduleBeatDetect(false), 50);
    }
    if (!S.mkey || S.mkey.auto) {
      S.mkey = null;
      setTimeout(() => scheduleKeyDetect(false), 400);
    }
    normalize();
    S.stretch = null;
    S.stretchHQ = null;
    S.curBackBlob = file;
    $('#backName').textContent = file.name;
    $('#backClear').hidden = false;
    app.updateDur();
    updateTime();
    let msg = 'Backing loaded. Press Play and sing along.';
    if (S.cur.libId != null) {
      try {
        const r = await libAddBacking(S.cur.libId, file.name.replace(/\.[a-z0-9]+$/i, ''), file, false);
        if (r) {
          S.curBacks = r.backs;
          S.curBackSel = r.sel;
          renderBackPick();
        }
        await renderLib();
        msg =
          S.curBacks.length > 1
            ? 'Backing added to this song. Switch between its ' + S.curBacks.length + ' backings in the Kept backings menu.'
            : 'Backing loaded and kept with this song in the library.';
      } catch (e) {
        msg = 'Backing loaded, but it could not be saved in the library (storage may be full).';
      }
    }
    setStatus(msg);
  } catch (err) {
    setStatus('Could not read this audio file. Try an MP3, M4A or WAV file.', true);
  }
}

// Remove: the backing stops playing (a kept one stays with the song)
function clearBacking() {
  stop();
  S.backBuf = null;
  S.curBackBlob = null;
  S.curBackSel = -1;
  renderBackPick();
  S.stretch = null;
  S.stretchHQ = null;
  $('#backName').textContent = 'None loaded.';
  $('#backClear').hidden = true;
  app.updateDur();
  updateTime();
}

async function addCurrentToLib(btn) {
  if (!S.guideBuf || !S.tT) return;
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'Saving…';
  try {
    const name = $('#songName').textContent.trim() || 'Song';
    const pcm = await toInt16(S.guideBuf, LIB_SR);
    const id = await libPut({
      name,
      part: S.part,
      created: Date.now(),
      dur: S.guideBuf.duration,
      sr: LIB_SR,
      pcm: pcm.buffer,
      contour: Float32Array.from(S.tM),
      contourOrig: Float32Array.from(S.tMorig),
      tt: Float32Array.from(S.tT),
      beat: S.beat ? { ...S.beat } : null,
      musicKey: S.mkey ? { ...S.mkey } : null,
      view: S.viewManual ? { ...S.view } : null,
      sheet: S.sheet || null,
      lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })),
    });
    unpubMark(S.part, name, 'new song');
    let note = 'Added to the library.';
    if (S.backBuf) {
      try {
        const bb =
          S.curBackBlob || (await encodeMp3(S.backBuf, 96, (p) => setStatus('Saving the backing track… ' + Math.round(p * 100) + '%')));
        // the backing's name: its file name, else what the backing line shows, without "(this time only)" and the ending
        const bn = (
          (S.curBackBlob && S.curBackBlob.name) ||
          ($('#backName').textContent || 'Backing').replace(/ \((this time only|from library)\)$/, '')
        ).replace(/\.[a-z0-9]+$/i, '');
        S.curBacks = [{ name: bn, blob: bb, sep: !S.curBackBlob }];
        S.curBackSel = 0;
        await libSetBacks(id, S.curBacks, 0);
        note = 'Added to the library with its backing track.';
      } catch (e) {
        note = 'Added to the library (the backing could not be saved).';
      }
    }
    S.cur = { libId: id, fromFile: false };
    btn.hidden = true;
    renderBackPick();
    await renderLib();
    setStatus(note);
  } catch (err) {
    setStatus('Could not add it to the library: ' + ((err && err.message) || 'storage may be full') + '.', true);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

export function initLoadFiles() {
  $('#addLib').addEventListener('click', (e) => addCurrentToLib(e.currentTarget));
  $('#guideFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadGuide(f).finally(() => (e.target.value = ''));
  });
  $('#backFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadBack(f).finally(() => (e.target.value = ''));
  });
  $('#backClear').addEventListener('click', clearBacking);
}
