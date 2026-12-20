// Separating a new song (moderator): the voice is taken out of a song file with the MDX-Net Voc_FT model, which runs in
// a worker (its code is the <script id="sepWorkerSrc"> in index.html). The voice becomes the guide, the rest the backing;
// with "Keep in library" both are saved and the set-up guide starts.
// The model (67 MB) is downloaded once and kept on the device (fileGet / filePut, js/storage.js).
// S.sep.token: every new separation or Cancel counts it up, so an answer from an older one is dropped.
// What it still needs from index.html (pitchLineOf, rangeKey, setTarget, songReady) it calls through app.
import { S, $, app } from '../state.js';
import { fileGet, filePut, libPut, libSetBacks } from '../storage.js';
import { decode } from '../sound.js';
import { RT } from '../mic.js';
import { LIB_SR, encodeMp3, toInt16 } from '../encode.js';
import { fmtLeft } from '../lib/format.js';
import { setStatus } from './messages.js';
import { reviewBlocks } from './review.js';
import { leaveEditor } from './edits.js';
import { openScreen } from './modes.js';
import { stop } from './player.js';
import { renderBackPick } from './open-song.js';
import { renderLib } from './library.js';

import { unpubMark } from './unpublished.js';
import { paintSetup, setupSave } from './setup-guide.js';
import { pitchLineOf, rangeKey } from '../ranges.js';
import { setTarget } from './note-editor.js';

const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/ort.webgpu.min.js';
const ORT_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/';
const MODEL_PARTS = 5;
const MODEL_KEY = 'voc_ft_v1';
const MODEL_BYTES = 66762490;
const MODEL_URLS = [
  'https://huggingface.co/masszhou/mdxnet/resolve/main/UVR-MDX-NET-Voc_FT.onnx',
  'https://huggingface.co/Politrees/UVR_resources/resolve/main/models/MDXNet/UVR-MDX-NET-Voc_FT.onnx',
];

S.sep = { worker: null, token: 0 };

// the progress line and bar; p = 0…1, or null for an empty bar
function sepUI(text, p) {
  $('#sepText').textContent = text;
  $('#sepFill').style.width = (p == null ? 0 : Math.round(p * 100)) + '%';
}

async function fetchWithProgress(url, my, total) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const rd = r.body.getReader();
  const ch = [];
  let got = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    ch.push(value);
    got += value.length;
    if (my === S.sep.token) {
      sepUI(
        'Downloading the separation model… ' +
          Math.round(got / 1e6) +
          ' of ' +
          Math.round(total / 1e6) +
          ' MB (only the first time)',
        got / total,
      );
    }
  }
  return new Blob(ch);
}

// the kept model, else downloaded (two addresses, then the parts next to the page); null when cancelled meanwhile
async function getModel(my) {
  const cached = await fileGet(MODEL_KEY);
  if (cached && cached.size === MODEL_BYTES) return cached;
  let m = null;
  let lastErr = null;
  for (const u of MODEL_URLS) {
    try {
      const b = await fetchWithProgress(u, my, MODEL_BYTES);
      if (b.size === MODEL_BYTES) {
        m = b;
        break;
      }
      lastErr = new Error('unexpected file size');
    } catch (e) {
      lastErr = e;
    }
    if (my !== S.sep.token) return null;
  }
  if (!m) {
    // fallback: model parts uploaded next to the page
    try {
      const blobs = [];
      for (let i = 0; i < MODEL_PARTS; i++) {
        blobs.push(await fetchWithProgress('voc_ft.part' + i + '.wasm', my, MODEL_BYTES / MODEL_PARTS));
      }
      const b = new Blob(blobs);
      if (b.size === MODEL_BYTES) m = b;
    } catch (e) {}
  }
  if (!m) {
    throw new Error(
      'the separation model could not be downloaded (' +
        ((lastErr && lastErr.message) || 'network error') +
        '). Check the internet connection and try again',
    );
  }
  filePut(MODEL_KEY, m);
  return m;
}

async function separateSong(file) {
  if (S.sep.worker || reviewBlocks() || !(await leaveEditor('changing songs'))) return;
  stop();
  const my = ++S.sep.token;
  const name = file.name.replace(/\.(mp3|m4a|wav|ogg|aac|flac)$/i, '').replace(/_/g, ' ');
  openScreen('settings');
  $('#sepBox').hidden = false;
  $('#sepName').textContent = name;
  $('#engine').hidden = true;
  $('#sepCancel').hidden = false;
  $('#sepFile').disabled = true;
  let wake = null;
  let wurl = null;
  try {
    if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
  } catch (e) {}
  try {
    try {
      navigator.storage && navigator.storage.persist && navigator.storage.persist();
    } catch (e) {}
    sepUI('Reading the song…', 0);
    const mix = await decode(await file.arrayBuffer());
    if (my !== S.sep.token) return;
    const model = await getModel(my);
    if (!model || my !== S.sep.token) return;
    sepUI('Preparing the audio…', 0);
    // the model wants stereo at 44.1 kHz
    const sr = 44100;
    const len = Math.ceil(mix.duration * sr);
    const oc = new OfflineAudioContext(2, len, sr);
    const s = oc.createBufferSource();
    s.buffer = mix;
    s.connect(oc.destination);
    s.start();
    const st = await oc.startRendering();
    if (my !== S.sep.token) return;
    const L = st.getChannelData(0).slice();
    const R = st.getChannelData(1).slice();
    const mbuf = await model.arrayBuffer();
    wurl = URL.createObjectURL(
      new Blob([document.getElementById('sepWorkerSrc').textContent], { type: 'text/javascript' }),
    );
    const w = new Worker(wurl);
    S.sep.worker = w;
    sepUI('Starting the separation engine…', 0);
    let t0 = performance.now();
    const res = await new Promise((resolve, reject) => {
      w.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'mode') {
          const el = $('#engine');
          el.hidden = false;
          el.textContent = d.mode === 'gpu' ? 'Using graphics card' : 'Using processor only';
          el.classList.toggle('gpu', d.mode === 'gpu');
          t0 = performance.now();
          sepUI('Separating vocals… 0%', 0);
        } else if (d.type === 'progress') {
          const el = (performance.now() - t0) / 1000;
          sepUI('Separating vocals… ' + Math.round(d.p * 100) + '% · about ' + fmtLeft((el / d.p) * (1 - d.p)) + ' left', d.p);
        } else if (d.type === 'done') resolve(d);
        else if (d.type === 'error') reject(new Error(d.msg));
      };
      w.onerror = (e) => {
        e.preventDefault && e.preventDefault();
        reject(new Error(e.message || 'the separation engine could not start'));
      };
      w.postMessage({ model: mbuf, ortUrl: ORT_URL, ortDir: ORT_DIR, L: L.buffer, R: R.buffer, preferGpu: true }, [
        mbuf,
        L.buffer,
        R.buffer,
      ]);
    });
    w.terminate();
    S.sep.worker = null;
    if (my !== S.sep.token) return;
    sepUI('Finding the pitch line…', 1);
    // the voice in mono; the backing = the song minus the voice, in stereo
    const VL = new Float32Array(res.VL);
    const VR = new Float32Array(res.VR);
    const n = VL.length;
    const oL = st.getChannelData(0);
    const oR = st.getChannelData(1);
    const voc = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: sr });
    const vm = new Float32Array(n);
    for (let i = 0; i < n; i++) vm[i] = 0.5 * (VL[i] + VR[i]);
    voc.copyToChannel(vm, 0);
    const back = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
    const bl = new Float32Array(n);
    const br = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      bl[i] = oL[i] - VL[i];
      br[i] = oR[i] - VR[i];
    }
    back.copyToChannel(bl, 0);
    back.copyToChannel(br, 1);
    const pl = await pitchLineOf(voc, (p) => sepUI('Finding the pitch line… ' + Math.round(p * 100) + '%', 1), rangeKey(S.part));
    S.guideBuf = voc;
    S.backBuf = back;
    $('#backName').textContent = 'Backing from the separation (this time only)';
    $('#backClear').hidden = false;
    S.curBackBlob = null;
    S.cur = { libId: null, fromFile: true };
    S.curPart = S.part;
    RT.cm = null;
    S.sheet = null;
    S.curBacks = [];
    S.curBackSel = -1;
    renderBackPick();
    $('#addLib').hidden = false;
    S.lyrics = [];
    S.beat = null;
    S.beatTok++;
    setTarget(pl.tt, pl.mm);
    app.songReady(name, name + ' (separated vocals)');
    let note = '';
    if ($('#keepLib').checked) {
      sepUI('Saving to the library…', 1);
      try {
        const pcm = await toInt16(voc, LIB_SR);
        const id = await libPut({
          name,
          part: S.part,
          created: Date.now(),
          dur: voc.duration,
          sr: LIB_SR,
          pcm: pcm.buffer,
          contour: pl.mm,
          hop: pl.hop,
          t0: pl.t0,
        });
        S.cur = { libId: id, fromFile: false };
        $('#addLib').hidden = true;
        note = ' Saved in the library.';
        S.setup = {};
        setupSave();
        unpubMark(S.part, name, 'new song');
        try {
          const bb = await encodeMp3(back, 96, (p) =>
            sepUI('Saving the backing track to the library… ' + Math.round(p * 100) + '%', 1),
          );
          S.curBacks = [{ name: name + ' backing', blob: bb, sep: true }];
          S.curBackSel = 0;
          await libSetBacks(id, S.curBacks, 0);
          S.curBackBlob = bb;
          renderBackPick();
          note = ' Vocals and backing saved in the library.';
        } catch (e) {
          note = ' Vocals saved in the library (the backing could not be saved).';
        }
        await renderLib();
      } catch (err) {
        note = ' It could not be saved in the library (the browser storage may be full).';
      }
    }
    S.sep.last = { voc, name };
    sepUI('Done in ' + fmtLeft((performance.now() - t0) / 1000) + '.' + note, 1);
    $('#sepCancel').hidden = true;
    setStatus(
      'Ready. The separated vocals are the guide and the rest of the song is the backing.' +
        (S.setup ? ' Next: add the lyrics (see Set up this song in Admin).' : ' Press Play.'),
    );
    if (S.setup) {
      paintSetup();
      setTimeout(() => {
        const b = $('#setupBox');
        if (b && !b.hidden) b.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }, 300);
    }
  } catch (err) {
    if (my !== S.sep.token) return;
    if (S.sep.worker) {
      S.sep.worker.terminate();
      S.sep.worker = null;
    }
    sepUI('Separation stopped: ' + ((err && err.message) || 'unknown error') + '.', null);
    $('#sepCancel').hidden = true;
  } finally {
    if (wurl) URL.revokeObjectURL(wurl);
    try {
      wake && wake.release();
    } catch (e) {}
    $('#sepFile').disabled = false;
  }
}

function cancelSeparation() {
  S.sep.token++;
  if (S.sep.worker) {
    S.sep.worker.terminate();
    S.sep.worker = null;
  }
  sepUI('Cancelled.', null);
  $('#sepCancel').hidden = true;
  $('#sepFile').disabled = false;
}

export function initSeparate() {
  $('#sepFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) separateSong(f).finally(() => (e.target.value = ''));
  });
  $('#sepCancel').addEventListener('click', cancelSeparation);
}
