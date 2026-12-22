// The warm-ups: four fixed ones (whole voice, lower register, passaggio, higher register), fitted to a voice type.
// Pure: no page and no sound. The sound is made from the plan in js/ui/warmup.js.

// Notes as MIDI numbers (60 = C4). low, high: how far the warm-ups go, inside what most choir singers of that type reach.
// turn: the zone of the passaggio, its first and last note. For women it is the upper one (into head voice).
// Typical values after Richard Miller's tables; a single voice can sit a tone away (then choose the neighbouring type).
export const VOICE_TYPES = [
  { id: 'soprano', name: 'Soprano', low: 60, turn: [73, 78], high: 81 },
  { id: 'mezzo', name: 'Mezzo', low: 57, turn: [71, 76], high: 79 },
  { id: 'alto', name: 'Alto', low: 53, turn: [69, 74], high: 76 },
  { id: 'tenor', name: 'Tenor', low: 48, turn: [62, 67], high: 69 },
  { id: 'baritone', name: 'Baritone', low: 43, turn: [59, 64], high: 67 },
  { id: 'bass', name: 'Bass', low: 40, turn: [57, 62], high: 64 },
];
export const voiceType = (id) => VOICE_TYPES.find((v) => v.id === id) || null;

// the voice type a part's name suggests; other names go by the part's range ('low' or 'high')
export function typeOfPart(part, range) {
  const p = part || '';
  for (const [words, id] of [
    [/mezzo/i, 'mezzo'],
    [/sopran|treble/i, 'soprano'],
    [/alt/i, 'alto'],
    [/tenor/i, 'tenor'],
    [/bari/i, 'baritone'],
    [/bass/i, 'bass'],
  ])
    if (words.test(p)) return voiceType(id);
  return voiceType(range === 'high' ? 'mezzo' : 'baritone');
}

export const WARM_BEAT = 0.5; // seconds: 120 beats a minute
export const WARM_LEAD = 2; // seconds before the first chord

// patterns: [semitones above the root, beats] or [from, beats, to] for a slide
const FIVE_DOWN = [[7, 1], [5, 1], [4, 1], [2, 1], [0, 3]];
const SCALE = [[0, 1], [2, 1], [4, 1], [5, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 2]];
const ARPEGGIO = [[0, 1], [4, 1], [7, 1], [12, 1], [7, 1], [4, 1], [0, 2]];
const ARPEGGIO_DOWN = [[12, 1], [7, 1], [4, 1], [0, 4]];
const SIREN = [[0, 4, 12], [12, 4, 0]];
const FIFTH_SLIDE = [[0, 3, 7], [7, 1], [7, 3, 0]];
const SLOW_DOWN = [[4, 2], [2, 2], [0, 5]];
const SLOW_ARCH = [[0, 2], [2, 2], [4, 3], [2, 2], [0, 3]];
const OCTAVE_LEAP = [[0, 1], [12, 2], [7, 1], [4, 1], [0, 2]];

// each exercise: what you sing, what it is called (short: both fit one line on a narrow phone), the pattern, and the root of every repeat
const top = (span, notes) => notes.map((n) => n - span); // roots from the highest note of each repeat
export const WARMUPS = [
  {
    id: 'whole',
    name: 'Whole voice',
    tip: 'Easy volume, nothing forced.',
    steps: ({ low, turn: [, t] }) => [
      ['mm', 'five notes down', FIVE_DOWN, [8, 7, 6, 5].map((k) => low + k)],
      ['mah', 'scale', SCALE, [4, 5, 6, 7, 8, 9].map((k) => low + k)],
      ['nay', 'arpeggio', ARPEGGIO, top(12, [t - 4, t - 3, t - 2, t - 1, t])],
      ['lip trill', 'siren', SIREN, top(12, [t - 1, t, t + 1])],
      ['noo', 'five notes down', FIVE_DOWN, [6, 4, 2, 1].map((k) => low + k)],
    ],
  },
  {
    id: 'lower',
    name: 'Lower register',
    tip: 'Get softer as you go down, not louder. Leave out a note that only creaks.',
    steps: ({ low }) => [
      ['mum', 'five notes down', FIVE_DOWN, [9, 8, 7, 6, 5, 4, 3].map((k) => low + k)],
      ['zoo', 'slide up and down', FIFTH_SLIDE, [6, 5, 4, 3, 2].map((k) => low + k)],
      ['vee', 'arpeggio down', ARPEGGIO_DOWN, [5, 4, 3, 2, 1, 0].map((k) => low + k)],
      ['mah', 'slow, hold the end', SLOW_DOWN, [4, 3, 2, 1, 0].map((k) => low + k)],
      ['mah', 'scale', SCALE, [2, 4, 6].map((k) => low + k)],
    ],
  },
  {
    id: 'passaggio',
    name: 'Passaggio',
    tip: 'Stay light and let the vowel get narrower on the way up. Pushing makes the voice flip.',
    steps: ({ turn: [, t] }) => [
      ['lip trill', 'siren', SIREN, top(12, [t - 1, t, t + 1, t + 2])],
      ['noo', 'five notes down', FIVE_DOWN, top(7, [t - 2, t - 1, t, t + 1, t + 2, t + 1])],
      ['vee', 'slide up and down', FIFTH_SLIDE, top(7, [t - 2, t - 1, t, t + 1, t + 2])],
      ['mum', 'arpeggio', ARPEGGIO, top(12, [t - 3, t - 2, t - 1, t, t + 1, t - 1])],
      ['oo', 'slow and even', SLOW_ARCH, top(4, [t - 3, t - 2, t - 1, t])],
    ],
  },
  {
    id: 'higher',
    name: 'Higher register',
    tip: 'Light and short. Leave out the top notes when your throat gets tight.',
    steps: ({ high: h }) => [
      ['lip trill', 'siren', SIREN, top(12, [h - 6, h - 4, h - 2, h])],
      ['woo', 'five notes down', FIVE_DOWN, top(7, [h - 6, h - 5, h - 4, h - 3, h - 2])],
      ['nee', 'arpeggio, light', ARPEGGIO, top(12, [h - 5, h - 4, h - 3, h - 2, h - 1, h])],
      ['vee', 'octave leap', OCTAVE_LEAP, top(12, [h - 4, h - 3, h - 2, h - 1, h])],
      ['mum', 'five notes down', FIVE_DOWN, top(7, [h - 4, h - 6, h - 8, h - 10, h - 12])],
    ],
  },
];
export const warmupOf = (id) => WARMUPS.find((w) => w.id === id) || WARMUPS[0];

// Where a slide is after a share x (0 to 1) of its time: slow at both ends, so the turn at the top is round, like a voice
export const slideAt = (from, to, x) => from + ((to - from) * (1 - Math.cos(Math.PI * x))) / 2;

// the notes of a pattern from this root
function notesOf(pattern, r) {
  return pattern.map(([d, b, to], k) => {
    const x = to == null ? { m: r + d, b } : { m: r + d, b, to: r + to },
      next = pattern[k + 1];
    // a slide and what follows it on the same note are one breath: no gap between them
    if (next && (to ?? d) === next[0] && (to != null || next[2] != null)) x.tie = true;
    return x;
  });
}

// What is sung when. P: one thing after the other: { m, b (beats), to (slide), tie (goes on into the next without a gap) }, { rest: b } or { chord: root, b, demo (notes the app sings over the chord, from its 2nd beat) };
// lines: the lyric line of each repeat and where it starts in P; secs: how long it all takes; lo, hi: lowest and highest note.
export function warmupPlan(id, type) {
  const P = [],
    lines = [];
  warmupOf(id)
    .steps(type)
    .forEach(([syl, what, pattern, roots], i) => {
      if (i) P.push({ rest: 4 });
      for (const [n, r] of roots.entries()) {
        const sung = notesOf(pattern, r);
        // like a teacher: before the first repeat you hear the line over its chord; then every repeat gets a short chord
        // and you sing. The next repeats are the same line a step higher or lower, so they need no example.
        if (!n) {
          lines.push({ text: 'Listen first: “' + syl + '”', at: P.length });
          P.push({ chord: r, b: 1 + sung.reduce((a, x) => a + x.b, 0), demo: sung }, { rest: 1 });
        }
        lines.push({ text: '“' + syl + '” · ' + what, at: P.length });
        P.push({ chord: r, b: 2 }, { rest: 1 }, ...sung, { rest: 2 });
      }
    });
  const notes = P.filter((x) => x.m != null).flatMap((x) => [x.m, x.to ?? x.m]);
  return {
    P,
    lines,
    secs: WARM_LEAD + P.reduce((a, x) => a + (x.rest || x.b), 0) * WARM_BEAT + 1,
    lo: Math.min(...notes),
    hi: Math.max(...notes),
  };
}
