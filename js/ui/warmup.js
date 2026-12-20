// The warm-up on the screen: its sound (the voice in three kinds and the chords on Backing), opening it like a song,
// and the Warm-up voice in Settings. What is sung when: js/lib/warmup.js.
import { S, $, app } from '../state.js';
import { renderBackPick } from './open-song.js';
import { readText, save } from '../prefs.js';
import { warmSyl, warmupPlan } from '../lib/warmup.js';
import { m2f } from '../lib/pitch.js';
import { ensureCtx, GRAND_NOTES, grandLoad } from '../sound.js';
import { RT } from '../mic.js';
import { setStatus } from './messages.js';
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
async function makeWarmup(rk) {
  const sr = 22050,
    beat = 0.5,
    lead = 2.0,
    { P, lines, BG } = warmupPlan(rk);
  const total = lead + P.reduce((a, x) => a + (x.rest || x.b), 0) * beat + 1,
    oc = new OfflineAudioContext(1, Math.ceil(total * sr), sr);
  // the chords go on their own track (the Backing button), played with the piano recordings when they are on the phone, else a simple piano-like tone
  const cc = new OfflineAudioContext(1, Math.ceil(total * sr), sr),
    cbus = cc.createGain();
  cbus.gain.value = 0.55;
  cbus.connect(cc.destination);
  const chordNotes = (r) => [r - 12, r, r + 4, r + 7];
  // a soft sustained tone for drones and held chords (the piano would die away), and a soft sung "oo" for the second line
  const padNote = (m, st, dur) => {
    const v = m < 45 ? 0.16 : 0.12;
    [
      [1, 1],
      [2, 0.35],
      [3, 0.15],
      [4, 0.06],
    ].forEach(([h, a], k) => {
      const o = cc.createOscillator();
      o.type = 'sine';
      o.frequency.value = m2f(m) * h;
      o.detune.value = k % 2 ? 3 : -3;
      const g = cc.createGain();
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(v * a, st + 0.25);
      g.gain.setValueAtTime(v * a, st + dur - 0.1);
      g.gain.linearRampToValueAtTime(0, st + dur + 0.4);
      o.connect(g).connect(cbus);
      o.start(st);
      o.stop(st + dur + 0.45);
    });
  };
  const lineNote = (m, st, dur) => {
    const o = cc.createOscillator();
    o.type = 'triangle';
    o.frequency.value = m2f(m);
    const lf = cc.createOscillator();
    lf.frequency.value = 5;
    const lg = cc.createGain();
    lg.gain.value = 9;
    lf.connect(lg).connect(o.detune);
    const f = cc.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = cc.createGain(),
      en = st + dur - 0.06;
    g.gain.setValueAtTime(0, st);
    g.gain.linearRampToValueAtTime(0.5, st + 0.08);
    g.gain.setValueAtTime(0.5, en - 0.06);
    g.gain.linearRampToValueAtTime(0, en);
    o.connect(f).connect(g).connect(cbus);
    o.start(st);
    o.stop(en + 0.02);
    lf.start(st);
    lf.stop(en + 0.02);
  };
  const need = [...new Set(P.filter((x) => x.chord != null).flatMap((x) => chordNotes(x.chord)))],
    smp = {};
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
        [...new Set(need.map(nearest))].map(async (g) => {
          smp[g] = await grandLoad(g);
        }),
      ),
      new Promise((_, no) => setTimeout(() => no(new Error('slow')), 6000)),
    ]);
  } catch (e) {}
  const playChordNote = (m, st, dur) => {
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
  // the voice: bright (sawtooth, as before), warm "ah" (vowel formants around 700 and 1150 Hz, gentle vibrato) or soft "oo" (rounded, few overtones)
  const kind = warmVoice(),
    vib = oc.createOscillator();
  vib.frequency.value = kind === 'bright' ? 5.4 : 5.0;
  const vg = oc.createGain();
  vg.gain.value = kind === 'bright' ? 14 : kind === 'ah' ? 11 : 8;
  vib.connect(vg);
  vib.start(0);
  const bus = oc.createGain();
  bus.connect(oc.destination);
  let vf;
  if (kind === 'bright') {
    vf = oc.createBiquadFilter();
    vf.type = 'lowpass';
    vf.frequency.value = 1500;
    bus.gain.value = 0.3;
    vf.connect(bus);
  } else if (kind === 'ah') {
    vf = oc.createGain();
    const lp = oc.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1150;
    lp.Q.value = 0.5;
    lp.connect(bus);
    [
      [700, 5, 1],
      [1150, 6, 0.6],
      [2500, 7, 0.1],
    ].forEach(([f, q, g]) => {
      const bp = oc.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gg = oc.createGain();
      gg.gain.value = g;
      vf.connect(bp).connect(gg).connect(lp);
    });
    const body = oc.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 450;
    const bg = oc.createGain();
    bg.gain.value = 0.35;
    vf.connect(body).connect(bg).connect(lp);
    bus.gain.value = 0.9;
  } else {
    vf = oc.createBiquadFilter();
    vf.type = 'lowpass';
    vf.frequency.value = 700;
    vf.Q.value = 0.4;
    bus.gain.value = 0.5;
    vf.connect(bus);
  }
  (BG || []).forEach((e) => {
    const st = lead + e.at * beat,
      d = e.b * beat;
    e.notes.forEach((m) => (e.kind === 'pad' ? padNote : lineNote)(m, st, d));
  });
  const seg = [],
    lyr = [];
  let t = lead;
  P.forEach((x, i) => {
    const L = lines.find((l) => l.at === i);
    if (L) lyr.push({ text: L.text, t: +t.toFixed(3) });
    if (x.rest) {
      t += x.rest * beat;
      return;
    }
    if (x.chord != null) {
      chordNotes(x.chord).forEach((m) => playChordNote(m, t, x.b * beat));
      t += x.b * beat;
      return;
    }
    const d = x.b * beat,
      st = t,
      en = t + d - (x.to != null ? 0.02 : 0.08);
    const osc = oc.createOscillator();
    osc.type = kind === 'bright' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(m2f(x.m), st);
    if (x.to != null) osc.frequency.exponentialRampToValueAtTime(m2f(x.to), en);
    vg.connect(osc.detune);
    const at = kind === 'bright' ? 0.05 : 0.09,
      gn = oc.createGain();
    gn.gain.setValueAtTime(0, st);
    gn.gain.linearRampToValueAtTime(1, st + at);
    gn.gain.setValueAtTime(1, en - 0.06);
    gn.gain.linearRampToValueAtTime(0, en);
    osc.connect(gn).connect(vf);
    osc.start(st);
    osc.stop(en + 0.01);
    seg.push({ st, en, m: x.m, to: x.to });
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
    if (g && x >= g.st + 0.03 && x < g.en - 0.04) v = g.to != null ? g.m + ((g.to - g.m) * (x - g.st)) / (g.en - g.st) : g.m;
    mm.push(v);
  }
  const [buf, chords] = await Promise.all([oc.startRendering(), cc.startRendering()]);
  return {
    buf,
    chords,
    tt: Float32Array.from(tt),
    mm: Float32Array.from(mm),
    lyrics: lyr,
    lead,
    bpm: (1 / beat) * 60,
    Y: warmSyl(),
  };
}
export async function openWarmup(auto) {
  if (reviewBlocks() || !(await leaveEditor('opening the warm-up'))) return;
  try {
    stop();
    if (S.tap) stopTap();
    if (S.editMode) app.setEditMode(false);
    ensureCtx();
    const rk = rangeKey(S.part);
    if (!auto) setStatus('Making the warm-up…');
    const w = await makeWarmup(rk);
    S.guideBuf = w.buf;
    S.backBuf = w.chords;
    S.curBackBlob = null;
    $('#backName').textContent = 'Warm-up chords';
    $('#backClear').hidden = true;
    S.cur = { libId: null, fromFile: false, warmup: true };
    S.curPart = S.part;
    RT.cm = null;
    S.sheet = null;
    S.curBacks = [];
    S.curBackSel = -1;
    renderBackPick();
    $('#addLib').hidden = true;
    S.beat = { bpm: w.bpm, offset: w.lead, auto: false, bar: w.lead, bpb: 4 };
    S.beatTok++;
    S.pendingKey = null;
    S.lyrics = w.lyrics;
    S.openRec = null;
    setTarget(w.tt, w.mm);
    app.songReady('Warm-up (' + (rk === 'high' ? 'high' : 'low') + ' voice)', 'Warm-up');
    setStatus(
      (auto ? '' : 'Warm-up ready. ') +
        'About 3½ minutes: scales on “' +
        w.Y.scale +
        '”, arpeggios on “' +
        w.Y.arp +
        '”, sirens on “' +
        w.Y.siren +
        "” (new syllables every day), then three harmony exercises: holding over a drone, two parts, and chord tones. The app's own part is on Backing; turn Voice off to sing your line on your own. Press Play and sing along.",
    );
    if (!auto) window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  } catch (e) {
    setStatus('Could not make the warm-up: ' + ((e && e.message) || 'unknown error') + '.', true);
    return false;
  }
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
      await openWarmup(true);
      S.pos = Math.min(pos, S.dur);
      updateTime();
      draw();
      if (was) play();
      setStatus('Warm-up voice: ' + e.target.selectedOptions[0].text + '.');
    } else setStatus('Warm-up voice: ' + e.target.selectedOptions[0].text + '. It is used the next time you open the warm-up.');
  });
  $('#warmBtn').addEventListener('click', () => openWarmup(false));
}
