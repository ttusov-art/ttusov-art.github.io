// The warm-up's exercises: 5-note scales, arpeggios, sirens, then three harmony exercises, for a low or a high voice.
// Pure: no page and no sound. The sound is made from this plan in js/ui/warmup.js.
import { noteName } from './pitch.js';

// syllables of the day: a new mix every day (the same all day), shown in the lyric line of each exercise
export function warmSyl(d = new Date()) {
  let h = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const rnd = () => {
      h = (h * 1103515245 + 12345) & 0x7fffffff;
      return h / 0x7fffffff;
    },
    pick = (a) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 5; i++) rnd();
  const scale = pick(['nay', 'zee', 'mum', 'ma', 'vee', 'yah', 'bah', 'no']);
  let arp = pick(['mi', 'nay', 'zee', 'mum', 'vee', 'yah', 'noo', 'lah']);
  if (arp === scale) arp = 'mi';
  return {
    scale,
    arp,
    siren: pick(['lip trill', 'ng', 'oo', 'vee', 'zz', 'hum']),
    hold: pick(['oo', 'ah', 'noo', 'loo']),
    two: pick(['loo', 'noo', 'dah', 'mah']),
  };
}
export function warmupPlan(rk, Y = warmSyl()) {
  const o = rk === 'high' ? 12 : 0,
    P = [],
    lines = [],
    BG = [];
  let pos = 0; // P: what you sing {m, b (beats), to (glide)}, {rest:b}, {chord:root,b}; BG: the app's own part in the harmony exercises {at (beat), b, notes, kind}
  const push = (x) => {
    P.push(x);
    pos += x.rest != null ? x.rest : x.b;
  };
  const rep = (text, notes, root) => {
    lines.push({ text, at: P.length });
    push({ chord: root, b: 2 });
    push({ rest: 1 });
    notes.forEach(push);
  }; // like a teacher: the chord first, then you sing
  for (const k of [0, 1, 2, 3, 4, 5, 4, 2, 0]) {
    const r = 48 + o + k,
      sc = [0, 2, 4, 5, 7, 5, 4, 2, 0];
    rep(
      '“' + Y.scale + '” · scale from ' + noteName(r),
      sc.map((d, i) => ({ m: r + d, b: i === 8 ? 2 : 1 })).concat([{ rest: 2 }]),
      r,
    );
  }
  push({ rest: 4 });
  for (const k of [0, 1, 2, 3, 2, 0]) {
    const r = 45 + o + k,
      ar = [0, 4, 7, 12, 7, 4, 0],
      bb = [1, 1, 1, 2, 1, 1, 2];
    rep('“' + Y.arp + '” · arpeggio from ' + noteName(r), ar.map((d, i) => ({ m: r + d, b: bb[i] })).concat([{ rest: 3 }]), r);
  }
  push({ rest: 4 });
  for (let n = 0; n < 2; n++) {
    const r = 48 + o;
    rep('“' + Y.siren + '” · siren: slide up and down', [{ m: r, b: 8, to: r + 12 }, { m: r + 12, b: 8, to: r }, { rest: 4 }], r);
  }
  push({ rest: 4 });
  // harmony 1: hold over a drone. The app keeps the root sounding; you hold 1, 3, 5, 8 and back, until each one rings with it
  {
    const r = 48 + o;
    lines.push({ text: '“' + Y.hold + '” · harmony: hold over the drone (1 · 3 · 5 · 8)', at: P.length });
    BG.push({ at: pos, b: 2 + 7 * 4 + 2, notes: [r - 12, r - 5, r], kind: 'pad' });
    push({ rest: 2 });
    [0, 4, 7, 12, 7, 4, 0].forEach((d) => push({ m: r + d, b: 4 }));
    push({ rest: 2 });
    push({ rest: 3 });
  }
  // harmony 2: two parts. The app sings a line a third above you; then you take the upper line and the app sings below
  {
    const r = 48 + o,
      sc = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16],
      deg = [0, 1, 2, 3, 4, 3, 2, 1, 0],
      bb = [2, 2, 2, 2, 3, 1, 2, 2, 4];
    lines.push({ text: '“' + Y.two + '” · two parts: you the lower line, the app a third above', at: P.length });
    push({ chord: r, b: 2 });
    push({ rest: 1 });
    deg.forEach((g, i) => {
      BG.push({ at: pos, b: bb[i], notes: [r + sc[g + 2]], kind: 'line' });
      push({ m: r + sc[g], b: bb[i] });
    });
    push({ rest: 3 });
    lines.push({ text: '“' + Y.two + '” · two parts: now you the upper line, the app below', at: P.length });
    push({ chord: r, b: 2 });
    push({ rest: 1 });
    deg.forEach((g, i) => {
      BG.push({ at: pos, b: bb[i], notes: [r + sc[g]], kind: 'line' });
      push({ m: r + sc[g + 2], b: bb[i] });
    });
    push({ rest: 3 });
  }
  // harmony 3: chord tones. A chord sounds (I, IV, V, I); you find and sing its root, third and fifth
  {
    const r = 45 + o;
    lines.push({ text: '“' + Y.hold + '” · harmony: sing the chord tones (root · 3rd · 5th)', at: P.length });
    for (const [nm, c] of [
      ['I', 0],
      ['IV', 5],
      ['V', 7],
      ['I', 0],
    ]) {
      const t = [r + c, r + c + (nm === 'V' || nm === 'I' || nm === 'IV' ? 4 : 3), r + c + 7];
      BG.push({ at: pos, b: 9, notes: [r + c - 12, ...t], kind: 'pad' });
      push({ rest: 1 });
      push({ m: t[0], b: 2 });
      push({ m: t[1], b: 2 });
      push({ m: t[2], b: 3 });
      push({ rest: 1 });
    }
    push({ rest: 3 });
  }
  return { P, lines, BG, Y };
}
