// Unit tests for the pure helpers. Run: node tests/unit.mjs
import assert from 'node:assert/strict';
import { whiteKeys, chordOf, scaleSpelling, isBlack, octaveOf } from '../../js/lib/music.js';
import { baseC } from '../js/lib/laptop.js';
import { newer } from '../js/ui/update.js';
import { createTracker, keyPos, pitchPos, followTo } from '../js/lib/sung.js';
import { livePitch } from '../../js/lib/live-pitch.js';
import { m2f } from '../../js/lib/music.js';

const W = whiteKeys();
assert.equal(W.length, 52, 'a grand piano has 52 white keys');
assert.equal(W[0], 21); assert.equal(W.at(-1), 108);
assert.equal(isBlack(61), true); assert.equal(isBlack(64), false);
assert.equal(octaveOf(60), 4);

const C = { tonic: 0, mode: 'major' };
assert.deepEqual(chordOf(60, C), [60, 64, 67], 'C → C E G');
assert.deepEqual(chordOf(62, C), [62, 65, 69], 'D → D F A');
assert.deepEqual(chordOf(71, C), [71, 74, 77], 'B → B D F');
assert.deepEqual(chordOf(61, C), [61, 65, 68], 'outside the key: major');
assert.deepEqual(chordOf(57, { tonic: 9, mode: 'minor' }), [57, 60, 64], 'A minor → A C E');
assert.deepEqual(chordOf(60, null), [60, 64, 67], 'no key: major');

assert.equal(scaleSpelling({ tonic: 6, mode: 'major' })[5], 'E♯', 'F♯ major has E♯');
assert.equal(scaleSpelling({ tonic: 5, mode: 'major' })[10], 'B♭');
assert.equal(scaleSpelling(null)[0], 'C');

assert.equal(baseC(W, W.indexOf(48)), 48, 'view starts on C3 → laptop A = C3');
assert.equal(baseC(W, W.indexOf(50)), 60, 'view starts on D3 → next C');
assert.equal(baseC(W, W.indexOf(48) + 0.4), 60, 'C3 half off screen → C4');

assert.equal(newer('1.0.10', '1.0.9'), true);
assert.equal(newer('1.0.0', '1.0.0'), false);
assert.equal(newer('0.9.9', '1.0.0'), false);
// ----- Sing -----
// the pitch finder: every key from B1 to C6, 15 cents high, with overtones like a voice
const work = { x: null, cm: null };
for (const sr of [44100, 48000]) for (let m = 35; m <= 84; m++) {
  const f = m2f(m + 0.15), buf = Float32Array.from({ length: 2048 }, (_, i) =>
    [1, 0.6, 0.4, 0.2].reduce((v, a, h) => v + 0.1 * a * Math.sin(2 * Math.PI * f * (h + 1) * i / sr), 0));
  const got = livePitch(buf, sr, 60, 1200, null, work);
  assert.ok(Math.abs(got - m - 0.15) < 0.08, 'key ' + m + ' at ' + sr + ': found ' + got);
}
assert.ok(isNaN(livePitch(new Float32Array(2048), 48000, 60, 1200, null, work)), 'silence is no note');

const sing = (t, list, ms = 16) => { let r = null, at = t.at || 0; for (const p of list) r = t.feed(p, at += ms); t.at = at; return r; };
let t = createTracker();
assert.equal(sing(t, [57, 57]), null, 'two moments are not enough');
assert.equal(sing(t, [57]).note, 57);
assert.equal(sing(t, [69]).note, 57, 'one wrong moment lights no other key');
assert.equal(sing(t, Array(6).fill(57.55)).note, 57, 'just over half way: the key stays');
assert.equal(sing(t, Array(6).fill(57.7)).note, 58, 'clearly nearer to the next key: it moves on');
assert.equal(sing(t, Array(8).fill(NaN)).note, 58, 'a short gap keeps the key lit');
assert.equal(sing(t, Array(8).fill(NaN)), null, 'silence switches it off');
assert.equal(createTracker().ref(0), null);

assert.equal(keyPos(W, 60), W.indexOf(60) + 0.5); assert.equal(keyPos(W, 61), W.indexOf(60) + 1);
assert.equal(pitchPos(W, 64.5), W.indexOf(64) + 1, 'between E and F: on the line between the two');
assert.equal(pitchPos(W, 108), 51.5, 'the highest key'); assert.equal(pitchPos(W, 21), 0.5, 'the lowest');
const c3 = W.indexOf(48);
assert.equal(followTo(W, 60, c3, 15), null, 'on the screen: nothing moves');
assert.equal(followTo(W, 45, c3, 15), W.indexOf(45) - 7, 'below: to the middle');
assert.equal(followTo(W, 21, c3, 15), 0, 'not past the left end'); assert.equal(followTo(W, 108, c3, 15), 37, 'nor past the right end');
console.log('unit tests: all passed');
