// The microphone: opening, closing, and the pitch it hears right now. The sound is only measured, never kept or sent.
import { ensureCtx } from './audio.js';
import { livePitch } from '../../js/lib/live-pitch.js';
import { phoneMicFor } from '../../js/mic-choice.js';

const LOW = 60, HIGH = 1200;   // Hz: from a low bass (B1) to a high soprano (D6)
// the browser's phone-call filters would bend a sung note
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

let mic = null;     // { stream, src, an, buf } while it is open
let ticket = 0;     // counts up with every open and close: an answer that comes late is dropped
const work = { x: null, cm: null };

const stopTracks = stream => stream.getTracks().forEach(t => t.stop());

// Opens the microphone (the browser may ask first). Returns true, or false when it was closed again meanwhile.
// Throws the browser's error when it is not possible. onEnd: the microphone went away (unplugged, taken by a call).
export async function openMic(onEnd) {
  closeMic();
  const mine = ++ticket;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new DOMException('no microphone here', 'NotSupportedError');
  const ctx = ensureCtx();   // before the wait: the browser allows sound only right after a tap
  let stream = await navigator.mediaDevices.getUserMedia({ audio: RAW });
  const better = await phoneMicFor(stream);
  if (better) {
    try {
      const s2 = await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, deviceId: { exact: better.deviceId } } });
      stopTracks(stream);
      stream = s2;
    } catch (e) { /* the first microphone works too, only the headphones may sound worse */ }
  }
  if (mine !== ticket) { stopTracks(stream); return false; }
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 2048;
  src.connect(an);           // not to the loudspeaker: you never hear yourself
  mic = { stream, src, an, buf: new Float32Array(an.fftSize) };
  stream.getAudioTracks()[0].addEventListener('ended', () => { if (mine === ticket) onEnd(); });
  return true;
}

export function closeMic() {
  ticket++;
  if (!mic) return;
  stopTracks(mic.stream);
  mic.src.disconnect();
  mic = null;
}

// the note right now as a MIDI number with decimals, NaN = silence; ref: the note just sung, or null
export function hear(ref) {
  if (!mic) return NaN;
  mic.an.getFloatTimeDomainData(mic.buf);
  return livePitch(mic.buf, mic.an.context.sampleRate, LOW, HIGH, ref, work);
}
