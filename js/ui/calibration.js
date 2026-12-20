// "Measure delay": you clap along with a C scale, first with the sound (eyes closed), then with keys that light up (no sound).
// Step 1: the claps are late by headphones + microphone: the delay compensation.
// Step 2: only by the microphone (the screen is about instant): the difference to step 1 is the headphones, the picture delay.
import { S, $, app } from '../state.js';
import { ensureCtx } from '../sound.js';
import { startMic, stopMic } from '../mic.js';
import { m2f } from '../lib/pitch.js';
import { esc } from '../lib/format.js';
import { clapDelay, findClaps } from '../lib/claps.js';
import { setStatus } from './messages.js';
import { stop } from './player.js';
import { setDelay, setPictureDelay } from './delays.js';
import { rangeKey } from '../ranges.js';

const STEP = 0.75, // seconds per note
  COUNT = 4; // clicks (or dots) before the first note

// ----- the piano: one octave up and back down, 15 notes -----
function scaleNotes() {
  const base = rangeKey(S.curPart || S.part) === 'high' ? 60 : 48,
    up = [0, 2, 4, 5, 7, 9, 11, 12];
  return [...up, ...up.slice(0, -1).reverse()].map((x) => base + x);
}
function pianoSvg(base) {
  const white = [0, 2, 4, 5, 7, 9, 11, 12],
    black = [
      [1, 0],
      [3, 1],
      [6, 3],
      [8, 4],
      [10, 5],
    ], // the note, and the white key on its left
    w = 40,
    h = 150,
    octave = Math.floor(base / 12) - 1;
  const names = ['C' + octave, 'D', 'E', 'F', 'G', 'A', 'B', 'C' + (octave + 1)];
  const key = (note, x, width, height, r, cls) =>
    `<rect data-m="${base + note}" x="${x}" y="1" width="${width}" height="${height}" rx="${r}" class="${cls}"/>`;
  return (
    `<svg class="cal-piano" viewBox="0 0 ${w * 8 + 2} ${h + 2}" role="img" aria-label="Piano keys C to C">` +
    white
      .map(
        (note, i) =>
          key(note, 1 + i * w, w, h, 4, 'cw') +
          `<text x="${1 + i * w + w / 2}" y="${h - 12}" text-anchor="middle">${names[i]}</text>`,
      )
      .join('') +
    black.map(([note, i]) => key(note, 1 + (i + 1) * w - 13, 26, h * 0.6, 3, 'cb')).join('') +
    '</svg>'
  );
}
function playNote(m, t, dur, dest) {
  const c = S.ctx,
    env = c.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.9, t + 0.006);
  env.gain.setTargetAtTime(0.35, t + 0.006, 0.25);
  env.gain.setTargetAtTime(0.0001, t + dur, 0.08);
  env.connect(dest);
  [1, 0.45, 0.22, 0.12].forEach((loud, i) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.value = m2f(m) * (i + 1);
    g.gain.value = loud * 0.5;
    o.connect(g).connect(env);
    o.start(t);
    o.stop(t + dur + 0.6);
  });
}
function playClick(t, dest) {
  const c = S.ctx,
    o = c.createOscillator(),
    g = c.createGain();
  o.frequency.value = 1200;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.5, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.08);
}

// ----- one measurement: plays or shows the scale, records, and looks for the claps; null = cancelled (cal.cancel) -----
async function measure(kind, notes, root, cal) {
  const ctx = ensureCtx();
  if (ctx.state !== 'running') await ctx.resume();
  const t0 = ctx.currentTime + 0.6,
    start = t0 + COUNT * STEP,
    times = notes.map((_, k) => start + k * STEP),
    end = start + notes.length * STEP + 1.5; // room for slow (Bluetooth) headphones
  Object.assign(cal, { chunks: [], from: start - 0.5, to: end });
  S.cal = cal; // js/ui/takes.js puts the microphone's sound into it
  const out = ctx.createGain(); // all notes are planned at once, so cancelling needs one switch for them
  out.connect(S.limiter);
  if (kind === 'sound') {
    for (let i = 0; i < COUNT; i++) playClick(t0 + i * STEP, out);
    notes.forEach((m, k) => playNote(m, times[k], STEP * 0.9, out));
  }
  const keys = root.querySelectorAll('.cal-piano rect'),
    dots = root.querySelectorAll('.cal-count i'),
    bar = root.querySelector('.cal-prog i');
  await new Promise((done) => {
    const frame = () => {
      const now = ctx.currentTime;
      if (cal.cancel || now >= end) {
        done();
        return;
      }
      dots.forEach((d, i) => d.classList.toggle('on', now >= t0 + i * STEP && now < start));
      if (kind === 'picture') {
        const note = notes[times.findIndex((t) => now >= t && now < t + STEP * 0.9)];
        keys.forEach((r) => r.classList.toggle('lit', +r.dataset.m === note));
      }
      bar.style.width = Math.max(0, Math.min(100, ((now - t0) / (end - t0)) * 100)) + '%';
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  S.cal = null;
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
  setTimeout(() => out.disconnect(), 200);
  return cal.cancel ? null : clapDelay(findClaps(cal.chunks, ctx.sampleRate), times);
}

// ----- the microphone check: a bar that shows your claps -----
const MIC_CHECK =
  '<div class="cal-mic"><span class="cal-mic-lab">Microphone check: clap a few times</span><div class="cal-meter"><i></i></div><span class="cal-mic-note">–</span></div>';
function runMicCheck(box) {
  if (!box || !S.mic) return;
  const bar = box.querySelector('.cal-meter i'),
    note = box.querySelector('.cal-mic-note'),
    buf = new Float32Array(S.mic.an.fftSize);
  let peak = 0;
  const frame = () => {
    if (!box.isConnected || !S.mic) return;
    S.mic.an.getFloatTimeDomainData(buf);
    const rms = Math.sqrt(buf.reduce((e, v) => e + v * v, 0) / buf.length);
    peak = Math.max(rms, peak * 0.96);
    bar.style.width = Math.min(100, Math.sqrt(peak / 0.3) * 100) + '%';
    bar.className = peak < 0.01 ? 'q' : peak < 0.03 ? 'm' : '';
    note.textContent = peak < 0.004 ? '–' : peak < 0.01 ? 'too quiet' : peak < 0.03 ? 'quiet' : 'heard ✓';
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
// what was heard, after a step that did not work
function heardHtml({ hits, claps, level, lag }) {
  const loud = level < 0.01 ? 'very quiet' : level < 0.03 ? 'quiet' : level < 0.25 ? 'good' : 'very loud';
  return (
    '<div class="cal-diag"><div class="cal-hits">' +
    hits.map((ok, k) => `<span class="${ok ? 'ok' : ''}">${k + 1}</span>`).join('') +
    '</div><span class="small">Green: beats with a clap on time. Claps heard: ' +
    claps +
    ' · loudest: ' +
    loud +
    (lag != null ? ' · about ' + lag + ' ms late' : '') +
    '.</span></div>'
  );
}

// ----- the window -----
const para = (html, cls = '') => `<p class="kv-sub${cls}">${html}</p>`;
const CANCEL = { label: 'Cancel', value: null };
const STEPS = {
  sound: {
    intro: 'Step 1 of 2: follow the sound',
    text: '<b>Close your eyes and follow only the sound.</b> Listen to the 4 clicks without clapping, then the piano plays the scale up and back down: clap exactly on each note you hear.',
    running: 'Step 1: listening…',
    short: 'Eyes closed: clap on each piano note.',
    failed: 'Step 1 did not work',
    tip: ' Clap sharply, right on each note you hear.',
    redo: 'Redo step 1',
  },
  picture: {
    intro: 'Step 2 of 2: follow the picture',
    text: '<b>Watch the keys and follow only the picture.</b> Put the phone down where you can see it, so both hands are free. There is no sound now. Watch the 4 dots without clapping, then the keys light up one by one, up and back down: clap the moment each key lights up, all the way down to the last C.',
    running: 'Step 2: watching…',
    short: 'Clap the moment each key lights up.',
    failed: 'Step 2 did not work',
    tip: ' Clap as each key lights up, and keep going all the way down.',
    redo: 'Redo step 2',
  },
};
// one screen of the window; resolves with the value of the button pressed
function show(title, html, buttons, piano = null) {
  const body = $('#calBody');
  $('#calTitle').textContent = title;
  body.innerHTML =
    html +
    (piano
      ? pianoSvg(piano) +
        '<div class="cal-count" aria-hidden="true">' +
        '<i></i>'.repeat(COUNT) +
        '</div><div class="cal-prog"><i></i></div>'
      : '');
  runMicCheck(body.querySelector('.cal-mic'));
  return new Promise((pressed) => {
    $('#calBtns').replaceChildren(
      ...buttons.map(({ label, value, primary }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        if (primary) b.className = 'primary';
        b.addEventListener('click', () => pressed(value));
        return b;
      }),
    );
    $('#calBtns').firstChild.focus({ preventScroll: true });
  });
}
async function micOn() {
  if (S.mic) return true;
  if (!(await startMic())) return false;
  $('#micOn').checked = true;
  app.paintMic();
  return true;
}
// explains a step, measures, and offers another try until it works; null = cancelled
async function runStep(kind, notes) {
  const T = STEPS[kind];
  for (;;) {
    if (!(await show(T.intro, para(T.text), [{ label: 'OK, start', value: true, primary: true }, CANCEL], notes[0])))
      return null;
    if (kind === 'sound' && S.muteAll) app.setMuteAll(false);
    const cal = { cancel: false };
    show(T.running, para(T.short), [CANCEL], notes[0]).then(() => {
      cal.cancel = true;
    });
    const r = await measure(kind, notes, $('#calBody'), cal);
    if (!r || r.ok) return r;
    const again = [{ label: T.redo, value: true, primary: true }, CANCEL];
    if (!(await show(T.failed, para(esc(r.msg) + T.tip) + heardHtml(r.diag) + MIC_CHECK, again))) return null;
  }
}
function resultHtml(sound, picture, delay, pictureDelay) {
  const steady = (r) =>
    r.spread <= 30 ? 'very steady' : r.spread <= 60 ? 'steady' : 'a bit uneven, try again for a better value';
  const box = (name, ms, r) =>
    `<div><span>${name}</span><b>${ms} ms</b><small>${r.n} of 15 claps, ${steady(r)}</small></div>`;
  return (
    '<div class="cal-res">' +
    box('Delay compensation', delay, sound) +
    box('Picture delay', pictureDelay, picture) +
    '</div>' +
    (picture.ms < -60
      ? para(
          'In step 2 you clapped ahead of the keys (' +
            -picture.ms +
            ' ms early), so the picture delay may be off. For a better value, redo step 2 and clap only when each key lights up.',
          ' warn',
        )
      : '') +
    para(
      'The measured values replace the current ones (they are not added). Now: delay compensation ' +
        Math.round(S.delay * 1000) +
        ' ms, picture delay ' +
        Math.round((S.pdelay || 0) * 1000) +
        ' ms.',
    )
  );
}
async function talk() {
  const notes = scaleNotes(),
    octave = Math.floor(notes[0] / 12) - 1;
  if (!S.mic) {
    // the browser asks first, which can take a while
    const wait = show('Measure delay', para('Allow the microphone, then it goes on.'), [CANCEL]).then(() => 'cancel');
    if ((await Promise.race([micOn(), wait])) === 'cancel') {
      stopMic();
      return;
    }
  }
  const intro =
    'Two short steps of about 15 seconds. You clap along with a C major scale (C' +
    octave +
    ' up to C' +
    (octave + 1) +
    ' and back down): first with the sound, then with the picture. This sets both the delay compensation and the picture delay. Use the headphones you practise with, and clap sharply, near the phone.';
  const go = [{ label: 'Start measuring', value: true, primary: true }, CANCEL];
  if (!(await show('Measure delay', para(intro) + MIC_CHECK, go, notes[0]))) return;
  if (!(await micOn())) {
    await show('Measure delay', para('The microphone is needed for this. Allow it and try again.'), [
      { label: 'Close', value: null },
    ]);
    return;
  }
  let sound = null,
    picture = null;
  for (;;) {
    sound = sound || (await runStep('sound', notes));
    if (!sound) return;
    picture = picture || (await runStep('picture', notes));
    if (!picture) return;
    const delay = Math.max(0, Math.min(1500, Math.round(sound.ms / 10) * 10)),
      pictureDelay = Math.max(0, Math.min(600, delay, Math.round((sound.ms - picture.ms) / 10) * 10));
    const r = await show('Results', resultHtml(sound, picture, delay, pictureDelay), [
      { label: 'Use these', value: 'use', primary: true },
      { label: 'Redo step 1', value: 'sound' },
      { label: 'Redo step 2', value: 'picture' },
      CANCEL,
    ]);
    if (r === 'sound') sound = null;
    else if (r === 'picture') picture = null;
    else {
      if (r === 'use') useDelays(delay, pictureDelay);
      return;
    }
  }
}
function useDelays(delay, pictureDelay) {
  setDelay(delay);
  setPictureDelay(pictureDelay);
  const both = 'delay compensation ' + delay + ' ms, picture delay ' + pictureDelay + ' ms.';
  $('#calText').textContent = 'Measured: ' + both;
  setStatus('Delays set: ' + both);
}
async function openCalibration() {
  const v = $('#calView');
  if (!v.hidden) return;
  stop();
  const muted = S.muteAll;
  v.hidden = false;
  document.body.style.overflow = 'hidden';
  try {
    await talk();
  } finally {
    v.hidden = true;
    document.body.style.overflow = '';
    if (muted) app.setMuteAll(true); // step 1 needs sound; afterwards it is as before
    $('#calBtn').focus({ preventScroll: true });
  }
}
// the phone's Back button and Esc: the same as the last button, which is always Cancel or Close. False = it was not open
export function closeCalibration() {
  if ($('#calView').hidden) return false;
  $('#calBtns').lastChild.click();
  return true;
}
export function initCalibration() {
  $('#calBtn').addEventListener('click', openCalibration);
  // while the window is open the keys belong to it: Space must not start the song behind it
  window.addEventListener(
    'keydown',
    (e) => {
      if ($('#calView').hidden) return;
      e.stopPropagation();
      if (e.key === 'Escape') closeCalibration();
    },
    true,
  );
}
