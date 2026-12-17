// Keys and scales: names, spelling, the chord on a note. No page access.
// A key is { tonic: 0–11 (0 = C), mode: 'major' | 'minor' }.

// key names and spelling (letters follow the key signature: F♯ major has E♯, not F)
export const KEY_MAJ_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  KEY_MIN_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
export const SCALE_STEPS = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
export function keyName(k) {
  return (k.mode === 'major' ? KEY_MAJ_NAMES : KEY_MIN_NAMES)[k.tonic] + ' ' + k.mode;
}
export function relKey(k) {
  return k.mode === 'major'
    ? { tonic: (k.tonic + 9) % 12, mode: 'minor' }
    : { tonic: (k.tonic + 3) % 12, mode: 'major' };
}
export function scaleSpelling(k) {
  // pitch class → spelled name, for the 7 notes of the key
  const tn = (k.mode === 'major' ? KEY_MAJ_NAMES : KEY_MIN_NAMES)[k.tonic],
    L = 'CDEFGAB',
    NAT = [0, 2, 4, 5, 7, 9, 11],
    li = L.indexOf(tn[0]),
    out = {};
  SCALE_STEPS[k.mode].forEach((st, i) => {
    const pc = (k.tonic + st) % 12,
      l = (li + i) % 7,
      d = ((((pc - NAT[l]) % 12) + 18) % 12) - 6;
    out[pc] = L[l] + { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' }[d];
  });
  return out;
}
export function keyShort(k) {
  return (k.mode === 'major' ? KEY_MAJ_NAMES : KEY_MIN_NAMES)[k.tonic] + (k.mode === 'minor' ? 'm' : '');
} // F♯ = F♯ major, F♯m = F♯ minor

// chord mode: the triad of the key you are in, built on the note you play (C in C major: C E G; D: D F A; B: B D F). A note outside the key: major.
export function chordOf(m, k) {
  const st = SCALE_STEPS[k.mode],
    pc = (((m - k.tonic) % 12) + 12) % 12,
    i = st.indexOf(pc);
  if (i < 0) return [m, m + 4, m + 7];
  const up = (j) => {
    const q = i + j;
    return st[q % 7] + 12 * Math.floor(q / 7) - pc;
  };
  return [m, m + up(2), m + up(4)];
}
