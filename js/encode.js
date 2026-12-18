// Turning sound into something to keep: the vocals as 16-bit numbers for the library, a backing as an MP3 file,
// and loading a script library (lame for MP3, pdf.js) only when it is first needed.

// the sample rate of the vocals kept in the library
export const LIB_SR = 24000;

// adds <script src=url> to the page; resolves when it has loaded
export function loadScript(url) {
  return new Promise((res, rej) => {
    const sc = document.createElement('script');
    sc.src = url;
    sc.onload = res;
    sc.onerror = () => rej(new Error('could not load ' + url));
    document.head.appendChild(sc);
  });
}

// an AudioBuffer as an MP3 blob; onProg(0…1) now and then; mono mixes both channels into one
export async function encodeMp3(buf, kbps, onProg, mono = true) {
  if (!window.lamejs) await loadScript('lib/lame.min.js');
  const sr = buf.sampleRate;
  const n = buf.length;
  let chs;
  if (mono || buf.numberOfChannels < 2) {
    const a = buf.getChannelData(0);
    if (buf.numberOfChannels > 1) {
      const b = buf.getChannelData(1);
      const m = new Float32Array(n);
      for (let i = 0; i < n; i++) m[i] = 0.5 * (a[i] + b[i]);
      chs = [m];
    } else chs = [a];
  } else chs = [buf.getChannelData(0), buf.getChannelData(1)];
  const nc = chs.length;
  const enc = new lamejs.Mp3Encoder(nc, sr, kbps);
  const parts = [];
  const step = 1152 * 16;
  const toI = (x, a, b) => {
    const o = new Int16Array(b - a);
    for (let i = a; i < b; i++) {
      const v = Math.max(-1, Math.min(1, x[i]));
      o[i - a] = v < 0 ? v * 32768 : v * 32767;
    }
    return o;
  };
  for (let i = 0; i < n; i += step) {
    const j = Math.min(n, i + step);
    const L = toI(chs[0], i, j);
    const mp = nc === 2 ? enc.encodeBuffer(L, toI(chs[1], i, j)) : enc.encodeBuffer(L);
    if (mp.length) parts.push(new Uint8Array(mp));
    // let the page breathe (and show progress) now and then
    if ((i / step) % 40 === 0) {
      onProg && onProg(i / n);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: 'audio/mpeg' });
}

// an AudioBuffer as mono 16-bit numbers at sample rate sr, made louder up to 4× so the loudest point is at 90 %
export async function toInt16(buf, sr) {
  const len = Math.max(1, Math.ceil(buf.duration * sr));
  const oc = new OfflineAudioContext(1, len, sr);
  const s = oc.createBufferSource();
  s.buffer = buf;
  s.connect(oc.destination);
  s.start();
  const x = (await oc.startRendering()).getChannelData(0);
  let peak = 1e-6;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > peak) peak = a;
  }
  const g = Math.min(4, 0.9 / peak);
  const out = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = Math.max(-1, Math.min(1, x[i] * g));
    out[i] = v < 0 ? v * 32768 : v * 32767;
  }
  return out;
}
