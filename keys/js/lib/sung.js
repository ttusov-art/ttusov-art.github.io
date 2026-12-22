// Following a sung note: from the raw pitch of each moment to a steady key and a smooth dot. No page access.
// Pitches are MIDI numbers with decimals: 57.12 is A3, 12 cents high.
import { isBlack } from '../../../js/lib/music.js';
import { median } from '../../../js/lib/pitch.js';

const KEEP = 5;         // moments looked at together: one wrong moment never lights a key
const STAY = 0.6;       // the key stays lit until you are this far away (semitones), so it does not flicker between two keys
const HOLD_MS = 200;    // a short gap (a consonant, a breath) does not switch the key off

// feed(pitch or NaN, time in ms) → { m: pitch, note: key } or null while you are silent
export function createTracker() {
  let last = [], now = null, heard = -Infinity;
  return {
    feed(raw, t) {
      last.push(raw);
      if (last.length > KEEP) last.shift();
      const ok = last.filter(v => !isNaN(v));
      if (!isNaN(raw) && ok.length >= 3) {
        const m = median(ok);
        const note = now && Math.abs(m - now.note) <= STAY ? now.note : Math.round(m);
        now = { m, note };
        heard = t;
      } else if (now && t - heard > HOLD_MS) {
        now = null;
      }
      return now;
    },
    // the note just sung: helps the pitch finder to stay in the right octave
    ref: t => (now && t - heard < 1500 ? now.m : null),
  };
}

// where the middle of a key is, counted in white keys from the left end of the piano (whites: their MIDI notes)
export function keyPos(whites, m) {
  return isBlack(m) ? whites.indexOf(m - 1) + 1 : whites.indexOf(m) + 0.5;
}

// the same for a pitch between two keys: the dot slides from one middle to the next
export function pitchPos(whites, p) {
  const lo = whites[0], hi = whites[whites.length - 1];
  const q = Math.max(lo, Math.min(hi, p)), a = Math.min(hi - 1, Math.floor(q));
  const x = keyPos(whites, a), y = keyPos(whites, a + 1);
  return x + (y - x) * (q - a);
}

// a note that is not on the screen: the new left edge that puts it in the middle; null = it is on the screen already
export function followTo(whites, note, w0, view) {
  const x = keyPos(whites, note);
  if (x - 0.3 >= w0 && x + 0.3 <= w0 + view) return null;
  return Math.max(0, Math.min(whites.length - view, Math.round(x - view / 2)));
}
