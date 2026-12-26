// The microphone: choosing a good one (not a Bluetooth headset's), starting, stopping, recording, and the pitch it hears.
import { forget } from './prefs.js';
import { onRecChunk } from './ui/takes.js';
import { S, $, app } from './state.js';
import { livePitch } from './lib/live-pitch.js';
import { phoneMicFor, isBtMic } from './mic-choice.js';
import { setStatus } from './ui/messages.js';
import { ensureCtx } from './sound.js';
import { curRange } from './ranges.js';

const REC_SRC = `class PcRec extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0;this.t=0;}
process(inp){const c=inp[0]&&inp[0][0];if(c){if(this.n===0)this.t=currentTime;this.b.set(c,this.n);this.n+=c.length;if(this.n>=2048){this.port.postMessage({t:this.t,d:this.b.slice(0,this.n)});this.n=0;}}return true;}}
registerProcessor('pc-rec',PcRec);`;
async function attachRecorder(src) {
  const ctx = S.ctx,
    sink = ctx.createGain();
  sink.gain.value = 0;
  sink.connect(ctx.destination);
  try {
    if (!S.recModule) {
      const url = URL.createObjectURL(new Blob([REC_SRC], { type: 'text/javascript' }));
      await ctx.audioWorklet.addModule(url);
      S.recModule = true;
    }
    const node = new AudioWorkletNode(ctx, 'pc-rec');
    node.port.onmessage = (e) => onRecChunk(e.data.t, e.data.d);
    src.connect(node);
    node.connect(sink);
    S.recNode = node;
  } catch (err) {
    const sp = ctx.createScriptProcessor(2048, 1, 1);
    sp.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0);
      onRecChunk(e.playbackTime - d.length / ctx.sampleRate, d.slice());
    };
    src.connect(sp);
    sp.connect(sink);
    S.recNode = sp;
  }
}
// Starting can take a while, because the browser asks first. Everyone who wants the microphone meanwhile waits for the
// same start, so only one is ever open; stopMic during the start cancels it.
let starting = null;
let cancelled = false;
export function startMic() {
  cancelled = false;
  if (!starting)
    starting = openMic().finally(() => {
      starting = null;
    });
  return starting;
}
async function openMic() {
  if (S.mic) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setStatus(
      'This browser cannot use the microphone here. Open the page from an https:// address in Chrome, Safari or Ecosia.',
      true,
    );
    return false;
  }
  try {
    const ac = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let stream = null;
    if (S.micId) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { ...ac, deviceId: { exact: S.micId } } });
      } catch (e) {
        if (e && e.name === 'NotAllowedError') throw e;
        S.micId = null;
        forget('pc-mic');
      }
    }
    if (!stream) stream = await navigator.mediaDevices.getUserMedia({ audio: ac });
    // a remembered "Default" or headset microphone means call mode while Bluetooth headphones are connected: forget it
    if (S.micId) {
      try {
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter(
            (d) => d.kind === 'audioinput' && d.deviceId,
          ),
          d = devs.find((x) => x.deviceId === S.micId);
        if (
          devs.some((x) => isBtMic(x.label)) &&
          (S.micId === 'default' || S.micId === 'communications' || (d && isBtMic(d.label)))
        ) {
          S.micId = null;
          forget('pc-mic');
        }
      } catch (e) {} // no list of microphones: the one that opened stays
    }
    // first use / no choice made: avoid the Bluetooth headset's microphone (it forces call mode), use the phone's own
    let switched = null;
    if (!S.micId) {
      const alt = await phoneMicFor(stream);
      if (alt) {
        try {
          const s2 = await navigator.mediaDevices.getUserMedia({ audio: { ...ac, deviceId: { exact: alt.deviceId } } });
          stream.getTracks().forEach((t) => t.stop());
          stream = s2;
          switched = alt.label;
        } catch (e) {} // the first microphone stays in use
      }
    }
    const ctx = ensureCtx();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    an.smoothingTimeConstant = 0;
    src.connect(an);
    await attachRecorder(src);
    S.mic = { stream, an, src };
    S.micBuf = new Float32Array(an.fftSize);
    if (cancelled) {
      stopMic();
      return false;
    }
    $('#micDot').classList.add('live');
    app.paintMic();
    listMics(stream);
    if (switched)
      setStatus(
        'Singing into the phone’s microphone (' +
          switched +
          '), so Bluetooth headphones keep full sound and normal volume. You can change it in Settings.',
      );
    return true;
  } catch (err) {
    setStatus('The microphone was not allowed. Allow it in the browser’s site settings, then try again.', true);
    return false;
  }
}
export async function listMics(stream) {
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId);
    const sel = $('#micSel');
    sel.innerHTML = '';
    if (!devs.length || !devs.some((d) => d.label)) {
      const o = document.createElement('option');
      o.textContent = 'Turn on the microphone to choose one';
      o.value = '';
      sel.appendChild(o);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    let cur = stream ? stream.getAudioTracks()[0].getSettings().deviceId : S.micId || 'default';
    // Bluetooth headphones connected: leave out the choices that put them into call mode (Default and the headset's own microphone)
    const btOn = devs.some((d) => isBtMic(d.label)),
      bad = (d) => isBtMic(d.label) || d.deviceId === 'default' || d.deviceId === 'communications';
    if (!stream && btOn && (!S.micId || bad(devs.find((d) => d.deviceId === S.micId) || { deviceId: S.micId }))) {
      const p =
        devs.find((d) => !bad(d) && /speakerphone|built-?in|internal|phone/i.test(d.label)) ||
        devs.find((d) => !bad(d));
      if (p) cur = p.deviceId;
    } // what turning the microphone on will pick
    const show = btOn && devs.some((d) => !bad(d)) ? devs.filter((d) => !bad(d) || d.deviceId === cur) : devs;
    const nice = (d) =>
      /^speakerphone$/i.test(d.label)
        ? 'Phone microphone (Speakerphone)' + (btOn ? ', best with Bluetooth' : '')
        : /^headset earpiece$/i.test(d.label)
          ? 'Phone microphone (Earpiece)'
          : d.label;
    show.forEach((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = nice(d) || 'Microphone ' + (i + 1);
      if (d.deviceId === cur) o.selected = true;
      sel.appendChild(o);
    });
    if (devs.length === 1)
      sel.title =
        'Only one microphone is available right now. Connect or disconnect a headset and turn the microphone off and on to refresh the list.';
    const curDev = devs.find((d) => d.deviceId === cur),
      bt = curDev && isBtMic(curDev.label);
    $('#micNote').classList.toggle('warn', !!bt);
    if (bt && stream) {
      const alt = devs.find((d) => !isBtMic(d.label) && d.deviceId !== 'default' && d.deviceId !== 'communications');
      setStatus(
        'You are using the Bluetooth headset’s microphone. This switches the headset into phone-call mode, so the music gets quiet and the volume can’t be changed. In Settings, choose ' +
          (alt && alt.label ? '“' + alt.label + '”' : 'the phone’s own microphone') +
          ' instead and keep listening on the headset.',
        true,
      );
    }
  } catch (e) {} // only advice about the headset
}
export function stopMic() {
  cancelled = true;
  if (!S.mic) return;
  if (S.recNode) {
    try {
      S.recNode.disconnect();
    } catch (e) {} // was not connected any more
    S.recNode = null;
  }
  S.mic.stream.getTracks().forEach((t) => t.stop());
  S.mic.src.disconnect();
  S.mic = null;
  $('#micDot').classList.remove('live');
  app.paintMic();
}

// the note you sing right now (how it is found: js/lib/live-pitch.js); RT keeps its working memory
export const RT = { x: null, cm: null };
export function micPitch(ref) {
  S.mic.an.getFloatTimeDomainData(S.micBuf);
  const mr = curRange().mic;
  return livePitch(S.micBuf, S.ctx.sampleRate, mr[0], mr[1], ref, RT);
}
// called once at the start: fills the list in Settings and keeps it up to date
export function initMic() {
  listMics(null);
  try {
    navigator.mediaDevices &&
      navigator.mediaDevices.addEventListener('devicechange', () => listMics(S.mic ? S.mic.stream : null));
  } catch (e) {} // an old browser: the list is made when the microphone starts
}
