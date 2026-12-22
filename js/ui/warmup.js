// The warm-ups on the screen: the window to choose one, its sound (the voice in three kinds and the chords on Backing),
// opening it like a song, and the Warm-up voice in Settings. What is sung when: js/lib/warmup.js.
import { S, $, app } from '../state.js';
import { renderBackPick } from './open-song.js';
import { readText, save } from '../prefs.js';
import { slideAt, typeOfPart, VOICE_TYPES, voiceType, WARM_BEAT, WARM_LEAD, warmupOf, warmupPlan, WARMUPS } from '../lib/warmup.js';
import { m2f, noteName } from '../lib/pitch.js';
import { ensureCtx, GRAND_NOTES, grandLoad } from '../sound.js';
import { RT } from '../mic.js';
import { busyHide, busyShow, dlg, setStatus } from './messages.js';
import { reviewBlocks } from './review.js';
import { leaveEditor } from './edits.js';
import { stopTap } from './lyric-editor.js';
import { draw } from './graph.js';
import { stop, play, updateTime } from './player.js';
import { rangeKey } from '../ranges.js';
import { setTarget } from './note-editor.js';

function warmVoice() {
  const v = readText('pc-warmvoice');
  return ['bright', 'ah', 'oo'].includes(v) ? v : 'bright';
}
// the singer's voice type: chosen in the warm-up window and remembered, else what the part's name suggests
const myType = () => voiceType(readText('pc-warmtype')) || typeOfPart(S.part, rangeKey(S.part));

// The app's voice in this sound (ctx). Gives sing(note, start, held): puts one note of the plan there and returns its end;
// held: the note before goes on into this one.
function makeSinger(ctx) {
  // the voice: bright (sawtooth, as before), warm "ah" (vowel formants around 700 and 1150 Hz, gentle vibrato) or soft "oo" (rounded, few overtones)
  const kind = warmVoice(),
    vib = ctx.createOscillator();
  vib.frequency.value = kind === 'bright' ? 5.4 : 5.0;
  const vg = ctx.createGain();
  vg.gain.value = kind === 'bright' ? 14 : kind === 'ah' ? 11 : 8;
  vib.connect(vg);
  vib.start(0);
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  let vf;
  if (kind === 'bright') {
    vf = ctx.createBiquadFilter();
    vf.type = 'lowpass';
    vf.frequency.value = 1500;
    bus.gain.value = 0.3;
    vf.connect(bus);
  } else if (kind === 'ah') {
    vf = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1150;
    lp.Q.value = 0.5;
    lp.connect(bus);
    [
      [700, 5, 1],
      [1150, 6, 0.6],
      [2500, 7, 0.1],
    ].forEach(([f, q, g]) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gg = ctx.createGain();
      gg.gain.value = g;
      vf.connect(bp).connect(gg).connect(lp);
    });
    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 450;
    const bg = ctx.createGain();
    bg.gain.value = 0.35;
    vf.connect(body).connect(bg).connect(lp);
    bus.gain.value = 0.9;
  } else {
    vf = ctx.createBiquadFilter();
    vf.type = 'lowpass';
    vf.frequency.value = 700;
    vf.Q.value = 0.4;
    bus.gain.value = 0.5;
    vf.connect(bus);
  }
  // one voice sings all notes: its pitch and loudness move from note to note (a sound source per note took seconds on a phone)
  const osc = ctx.createOscillator(),
    env = ctx.createGain();
  osc.type = kind === 'bright' ? 'sawtooth' : 'triangle';
  vg.connect(osc.detune);
  env.gain.setValueAtTime(0, 0);
  osc.connect(env).connect(vf);
  osc.start(0);
  return (x, st, held) => {
    const d = x.b * WARM_BEAT,
      en = x.tie ? st + d : st + d - (x.to != null ? 0.02 : 0.08);
    if (x.to == null) osc.frequency.setValueAtTime(m2f(x.m), st);
    else {
      const curve = Float32Array.from({ length: 101 }, (_, k) => m2f(slideAt(x.m, x.to, k / 100)));
      osc.frequency.setValueCurveAtTime(curve, st, en - st - 0.001); // 1 ms short: it must not overlap the next note
    }
    if (!held) {
      env.gain.setValueAtTime(0, st);
      env.gain.linearRampToValueAtTime(1, st + (kind === 'bright' ? 0.05 : 0.09));
    }
    if (!x.tie) {
      env.gain.setValueAtTime(1, en - 0.06);
      env.gain.linearRampToValueAtTime(0, en);
    }
    return en;
  };
}

// Gives chordOf(root, secs): the sound of one chord, played with the piano recordings when they are on the phone, else a
// simple piano-like tone. Each chord is made on its own, a few seconds long: all of them in one five-minute sound took
// four times as long, because every note then takes part from start to end.
async function makePiano(sr, roots) {
  const chordNotes = (r) => [r - 12, r, r + 4, r + 7];
  const smp = {};
  const nearest = (m) => {
    let best = null;
    for (const g of GRAND_NOTES) {
      if (best == null || Math.abs(g - m) < Math.abs(best - m)) best = g;
    }
    return best;
  };
  try {
    await Promise.race([
      Promise.all(
        [...new Set(roots.flatMap(chordNotes).map(nearest))].map(async (g) => {
          smp[g] = await grandLoad(g);
        }),
      ),
      new Promise((_, no) => setTimeout(() => no(new Error('slow')), 6000)),
    ]);
  } catch (e) {} // offline or a slow connection: the simple piano-like tone below fills in
  const playNote = (cc, cbus, m, st, dur) => {
    const g = nearest(m),
      buf = smp[g],
      gn = cc.createGain(),
      v = m < 48 ? 0.55 : 0.4;
    if (buf) {
      const src = cc.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.pow(2, (m - g) / 12);
      gn.gain.setValueAtTime(v, st);
      gn.gain.setValueAtTime(v, st + dur - 0.15);
      gn.gain.linearRampToValueAtTime(0, st + dur + 0.35);
      src.connect(gn).connect(cbus);
      src.start(st);
      src.stop(st + dur + 0.4);
      return;
    }
    [1, 2, 3, 4].forEach((h, k) => {
      const o = cc.createOscillator();
      o.type = 'sine';
      o.frequency.value = m2f(m) * h;
      const hg = cc.createGain(),
        a = v * [0.6, 0.25, 0.1, 0.05][k];
      hg.gain.setValueAtTime(0, st);
      hg.gain.linearRampToValueAtTime(a, st + 0.01);
      hg.gain.exponentialRampToValueAtTime(a * 0.25, st + dur);
      hg.gain.linearRampToValueAtTime(0, st + dur + 0.3);
      o.connect(hg).connect(cbus);
      o.start(st);
      o.stop(st + dur + 0.35);
    });
  };
  const made = {}; // the same chord comes back in several exercises
  return async (root, secs) => {
    const key = root + '/' + secs;
    if (made[key]) return made[key];
    const cc = new OfflineAudioContext(1, Math.ceil((secs + 0.45) * sr), sr),
      cbus = cc.createGain();
    cbus.gain.value = 0.55;
    cbus.connect(cc.destination);
    chordNotes(root).forEach((m) => playNote(cc, cbus, m, 0, secs));
    return (made[key] = (await cc.startRendering()).getChannelData(0));
  };
}

async function makeWarmup(plan) {
  const sr = 22050,
    beat = WARM_BEAT,
    lead = WARM_LEAD,
    { P, lines, secs: total } = plan,
    oc = new OfflineAudioContext(1, Math.ceil(total * sr), sr);
  const chordList = []; // { root, t, secs }: on their own track, the Backing button
  const sing = makeSinger(oc);
  // the examples (Listen first): the same sound as your line, copied to Backing when it is made. So the voice sings
  // everything only once, and you hear the example also with Voice off
  const copies = []; // { from, to, secs }
  let example = null; // the one whose line comes next
  const seg = [],
    lyr = [];
  let t = lead;
  P.forEach((x, i) => {
    const L = lines.find((l) => l.at === i);
    if (L) lyr.push({ text: L.text, t: +t.toFixed(3), listen: x.demo != null });
    if (x.rest) {
      t += x.rest * beat;
      return;
    }
    if (x.chord != null) {
      chordList.push({ root: x.chord, t, secs: x.b * beat });
      if (x.demo) example = { to: t + beat, secs: (x.b - 1) * beat };
      t += x.b * beat;
      return;
    }
    const d = x.b * beat,
      st = t,
      held = P[i - 1].tie, // the note before goes on into this one
      en = sing(x, st, held);
    if (example) {
      copies.push({ from: st, ...example });
      example = null;
    }
    // the line on the graph starts and ends a little inside the sound, but has no gap inside a slide
    seg.push({ st, en, m: x.m, to: x.to, from: held ? st : st + 0.03, till: x.tie ? en : en - 0.04 });
    t += d;
  });
  const tt = [],
    mm = [];
  let j = 0;
  for (let x = 0; x < total; x += 0.01) {
    tt.push(+x.toFixed(2));
    while (j < seg.length - 1 && x >= seg[j].en) j++;
    const g = seg[j];
    let v = NaN;
    if (g && x >= g.from && x < g.till) v = g.to != null ? slideAt(g.m, g.to, (x - g.st) / (g.en - g.st)) : g.m;
    mm.push(v);
  }
  const chords = oc.createBuffer(1, oc.length, sr),
    back = chords.getChannelData(0),
    chordOf = await makePiano(sr, chordList.map((c) => c.root)),
    add = (sound, from, to, n) => {
      for (let i = 0; i < n && to + i < back.length; i++) back[to + i] += sound[from + i];
    };
  const buf = await oc.startRendering(),
    voice = buf.getChannelData(0);
  for (const c of chordList) {
    const sound = await chordOf(c.root, c.secs);
    add(sound, 0, Math.round(c.t * sr), sound.length);
  }
  for (const { from, to, secs } of copies) add(voice, Math.round(from * sr), Math.round(to * sr), Math.round(secs * sr));
  return {
    buf,
    chords,
    tt: Float32Array.from(tt),
    mm: Float32Array.from(mm),
    lyrics: lyr,
    lead,
    bpm: (1 / beat) * 60,
  };
}
const mins = (secs) => Math.max(1, Math.round(secs / 60)) + ' min';
let making = 0; // counts up with every warm-up that is made; an older one that is ready later is dropped

// Opens a warm-up like a song. auto: the app does it by itself (no song to open, a new Warm-up voice)
export async function openWarmup(auto, id = 'whole') {
  if (reviewBlocks() || !(await leaveEditor('opening the warm-up'))) return;
  const no = ++making,
    before = S.guideBuf,
    w = warmupOf(id),
    type = myType(),
    plan = warmupPlan(w.id, type);
  try {
    stop();
    if (S.tap) stopTap();
    if (S.editMode) app.setEditMode(false);
    ensureCtx();
    if (!$('#bootView')) busyShow('Making the warm-up…'); // the start screen says it itself
    await new Promise((r) => setTimeout(r, 30)); // let the circle show before the work starts
    const made = await makeWarmup(plan);
    if (no !== making || S.guideBuf !== before) return false; // something else was opened meanwhile
    if (S.playing) stop(); // Space during the wait starts the song before
    S.guideBuf = made.buf;
    S.backBuf = made.chords;
    S.curBackBlob = null;
    $('#backName').textContent = 'Warm-up chords';
    $('#backClear').hidden = true;
    S.cur = { libId: null, fromFile: false, warmup: w.id };
    S.curPart = S.part;
    RT.cm = null;
    S.sheet = null;
    S.curBacks = [];
    S.curBackSel = -1;
    renderBackPick();
    $('#addLib').hidden = true;
    S.beat = { bpm: made.bpm, offset: made.lead, auto: false, bar: made.lead, bpb: 4 };
    S.beatTok++;
    S.pendingKey = null;
    S.lyrics = made.lyrics;
    S.openRec = null;
    setTarget(made.tt, made.mm);
    app.songReady('Warm-up: ' + w.name, 'Warm-up');
    setStatus('Press Play: listen first, then sing each line (' + type.name.toLowerCase() + ', ' + mins(plan.secs) + '). ' + w.tip + ' The chords and examples are on Backing; turn Voice off to sing on your own.');
    if (!auto) window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  } catch (e) {
    setStatus('Could not make the warm-up: ' + ((e && e.message) || 'unknown error') + '. Try again, or reload the app.', true);
    return false;
  } finally {
    if (no === making) busyHide();
  }
}

// what a warm-up does for this voice, in a few words with its notes
function aboutWarmup(w, type, plan) {
  if (w.id === 'lower') return 'Down to ' + noteName(plan.lo);
  if (w.id === 'passaggio') return 'Through your break, ' + type.turn.map(noteName).join('–');
  if (w.id === 'higher') return 'Up to ' + noteName(plan.hi);
  return 'A bit of everything, ' + noteName(plan.lo) + '–' + noteName(plan.hi);
}
// the window behind ⋯ → Warm-up: your voice type, and the warm-ups for it
async function chooseWarmup() {
  const rows = () =>
    WARMUPS.map((w) => {
      const type = myType(),
        plan = warmupPlan(w.id, type);
      return `<button type="button" class="wu-row" data-id="${w.id}"><span class="wu-txt"><b>${w.name}</b><span class="wu-what">${aboutWarmup(w, type, plan)}</span></span><span class="wu-min">${mins(plan.secs)}</span></button>`;
    }).join('');
  const r = await dlg({
    title: 'Warm-up',
    html:
      '<div class="pr-dlg"><div class="pr-set"><label for="warmType">Your voice type</label><select id="warmType">' +
      VOICE_TYPES.map((v) => `<option value="${v.id}">${v.name}</option>`).join('') +
      '</select></div><div class="wu-list" id="warmList"></div></div>',
    onOpen: (body, done) => {
      const sel = $('#warmType'),
        list = $('#warmList');
      sel.value = myType().id;
      list.innerHTML = rows();
      sel.addEventListener('change', () => {
        save('pc-warmtype', sel.value, 'your voice type');
        list.innerHTML = rows();
      });
      list.addEventListener('click', (e) => {
        const b = e.target.closest('[data-id]');
        if (b) done(b.dataset.id);
      });
      list.querySelector('button').focus({ preventScroll: true });
    },
  });
  if (r.value) openWarmup(false, r.value);
}
// called once at the start
export function initWarmup() {
  $('#warmVoice').value = warmVoice();
  $('#warmVoice').addEventListener('change', async (e) => {
    save('pc-warmvoice', e.target.value, 'the warm-up voice');
    if (S.cur && S.cur.warmup) {
      const pos = S.pos,
        was = S.playing;
      if (was) stop();
      await openWarmup(true, S.cur.warmup);
      S.pos = Math.min(pos, S.dur);
      updateTime();
      draw();
      if (was) play();
      setStatus('Warm-up voice: ' + e.target.selectedOptions[0].text + '.');
    } else setStatus('Warm-up voice: ' + e.target.selectedOptions[0].text + '. It is used the next time you open the warm-up.');
  });
  $('#warmBtn').addEventListener('click', chooseWarmup);
}
