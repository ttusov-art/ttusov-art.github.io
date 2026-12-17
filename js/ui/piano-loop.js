// The piano's loop pedal (free length): tap Loop and play, the loop starts with your first note. Tap again to close it,
// and it repeats. Tap again to add a layer on top (tap to finish it); ↶ takes the last layer away, ❚❚ pauses, ✕ clears.
import { S, $ } from '../state.js';

// from the piano, handed over by initLoop: sound, and marks / info to repaint the keys and the line on top
let ensureCtx, voiceOn, voiceOff, keyVol, marks, info;

export const LP = {
  state: 'empty',
  ev: [],
  len: 0,
  t0: 0,
  layer: 0,
  muted: false,
  timer: null,
  live: [],
  sounding: new Set(),
};
function lpNow() {
  return ensureCtx().currentTime;
}
export function loopNoteOn(m) {
  if (LP.state === 'arm') {
    LP.state = 'rec';
    LP.t0 = lpNow();
    LP.layer = 1;
    loopPaint();
  }
  if (LP.state !== 'rec' && LP.state !== 'dub') return null;
  const s = LP.state === 'rec' ? lpNow() - LP.t0 : (((lpNow() - LP.t0) % LP.len) + LP.len) % LP.len;
  const e = { m, s, e: null, layer: LP.layer, abs: lpNow() };
  LP.ev.push(e);
  return e;
}
export function loopNoteOff(e) {
  if (!e || e.e != null) return;
  const d = lpNow() - e.abs;
  e.d = LP.len ? Math.min(LP.len, d) : d;
  e.e = 1;
}
function loopTap() {
  if (LP.state === 'empty') {
    LP.ev = [];
    LP.state = 'arm';
  } else if (LP.state === 'arm') {
    LP.state = 'empty';
  } else if (LP.state === 'rec') {
    const now = lpNow();
    LP.len = now - LP.t0;
    if (LP.len < 0.4) {
      LP.state = 'empty';
      LP.ev = [];
      LP.len = 0;
      loopPaint();
      return;
    }
    LP.ev.forEach((e) => {
      if (e.e == null) {
        e.d = Math.min(LP.len, now - e.abs);
        e.e = 1;
      }
    });
    LP.state = 'play';
    LP.muted = false;
    LP.next = LP.t0 + LP.len;
    loopRun();
  } else if (LP.state === 'play') {
    LP.state = 'dub';
    LP.layer++;
  } else if (LP.state === 'dub') {
    LP.ev.forEach((e) => {
      if (e.e == null) {
        e.d = Math.min(LP.len, lpNow() - e.abs);
        e.e = 1;
      }
    });
    LP.state = 'play';
  }
  loopPaint();
}
// the scheduler: every 25 ms, notes of the coming 120 ms are started at their exact time on the audio clock
function loopRun() {
  clearInterval(LP.timer);
  const tick = () => {
    if (!LP.len) return;
    const now = lpNow(),
      ahead = now + 0.12;
    while (LP.next < ahead) {
      const c0 = LP.next;
      if (!LP.muted)
        LP.ev.forEach((e) => {
          if (e.e == null && LP.state === 'dub' && e.layer === LP.layer) return;
          const t = c0 + e.s,
            d = Math.max(0.05, e.d || 0.3);
          const v = voiceOn(e.m, S.keySound, S.limiter, keyVol() * 0.8, t);
          voiceOff(v, false, t + d);
          LP.live.push({ v, m: e.m, a: t, b: t + d });
        });
      LP.next += LP.len;
    }
    LP.live = LP.live.filter((x) => x.b > now - 0.6);
    const snd = new Set(LP.live.filter((x) => x.a <= now && x.b > now).map((x) => x.m));
    if (snd.size !== LP.sounding.size || [...snd].some((m) => !LP.sounding.has(m))) {
      LP.sounding = snd;
      marks();
    }
    const bar = $('#pnoLoopBar');
    if (bar) bar.style.width = (100 * ((((now - LP.t0) % LP.len) + LP.len) % LP.len)) / LP.len + '%';
  };
  tick(); // at once: waiting for the timer would play the first repeat late
  LP.timer = setInterval(tick, 25);
}
export function loopStop(clear) {
  clearInterval(LP.timer);
  LP.timer = null;
  LP.live.forEach((x) => voiceOff(x.v, true));
  LP.live = [];
  LP.sounding = new Set();
  if (clear) {
    LP.state = 'empty';
    LP.ev = [];
    LP.len = 0;
    LP.layer = 0;
  }
  loopPaint();
  marks();
}
function loopPaint() {
  const b = $('#pnoLoop');
  if (!b) return;
  const st = LP.state;
  b.className = st === 'empty' || st === 'play' ? '' : st;
  $('#pnoLoopT').textContent = {
    empty: '● Loop',
    arm: 'Play to start…',
    rec: '■ Close loop',
    play: '● Add layer',
    dub: '■ Finish layer',
  }[st];
  $('#pnoLpx').hidden = !LP.len;
  $('#pnoLpMute').textContent = LP.muted ? '▶' : '❚❚';
  $('#pnoLpMute').setAttribute('aria-label', LP.muted ? 'Play the loop' : 'Pause the loop');
  $('#pnoLpUndo').disabled = !LP.ev.some((e) => e.layer > 1);
  if (!LP.len) $('#pnoLoopBar').style.width = '0';
  info();
}

export function initLoop(piano) {
  ({ ensureCtx, voiceOn, voiceOff, keyVol, marks, info } = piano);
  $('#pnoLoop').addEventListener('click', loopTap);
  $('#pnoLpMute').addEventListener('click', () => {
    LP.muted = !LP.muted;
    if (LP.muted) {
      LP.live.forEach((x) => voiceOff(x.v, true));
      LP.live = [];
    }
    loopPaint();
  });
  $('#pnoLpUndo').addEventListener('click', () => {
    const top = Math.max(...LP.ev.map((e) => e.layer));
    if (top > 1) {
      LP.ev = LP.ev.filter((e) => e.layer !== top);
      LP.layer = top - 1;
      if (LP.state === 'dub') LP.state = 'play';
    }
    loopPaint();
  });
  $('#pnoLpClear').addEventListener('click', () => loopStop(true));
}
