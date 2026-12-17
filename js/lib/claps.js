// Measuring a delay with claps: finding them in the microphone's sound, and how late they were after the notes. No page access.

const HOP = 0.002; // the sound is looked at in steps of 2 ms
const middle = (list) => list[list.length >> 1];

// chunks: the recorded pieces [{ t: start time in s, d: samples }]. Gives the times of the claps (on) and the loudness (level)
export function findClaps(chunks, sampleRate) {
  if (!chunks.length) return { on: [], level: 0 };
  const env = sharpness(chunks, sampleRate),
    m = env.length;
  const sorted = Array.from(env).sort((a, b) => a - b),
    floor = sorted[Math.floor(m * 0.3)] || 0,
    level = sorted[Math.floor(m * 0.998)] || 0;
  if (level < 0.004) return { on: [], level };
  // candidates: sharp rises above what came just before (40 ms)
  const W = 20,
    found = [];
  for (let i = W; i < m - 1; i++) {
    let low = 1e9;
    for (let j = i - W; j < i; j++) if (env[j] < low) low = env[j];
    const rise = env[i] - low;
    if (!(rise > floor * 3 + 0.002 && rise >= env[i - 1] - low && env[i] >= env[i + 1])) continue;
    const last = found[found.length - 1],
      t = i * HOP;
    if (!last || t - last.t >= 0.18) found.push({ t, rise, i });
    else if (rise > last.rise) Object.assign(last, { t, rise, i });
  }
  if (!found.length) return { on: [], level };
  // compared with the typical clap, not the single loudest sound, so one very loud clap or a bump of the phone
  // does not hide the others
  const loudest = found
    .map((c) => c.rise)
    .sort((a, b) => b - a)
    .slice(0, 15);
  const on = found.filter((c) => c.rise >= middle(loudest) * 0.25).map((c) => chunks[0].t + startOf(env, c.i) * HOP);
  return { on, level };
}
// loudness of the sharp part of the sound: a simple high-pass keeps the clap and drops most of the piano and voice
function sharpness(chunks, sampleRate) {
  const n = chunks.reduce((a, c) => a + c.d.length, 0),
    x = new Float32Array(n);
  let at = 0;
  for (const c of chunks) {
    x.set(c.d, at);
    at += c.d.length;
  }
  for (let i = n - 1; i > 0; i--) x[i] -= x[i - 1];
  x[0] = 0;
  const hop = Math.round(sampleRate * HOP),
    env = new Float32Array(Math.floor(n / hop));
  for (let i = 0; i < env.length; i++) {
    let e = 0;
    for (let j = 0; j < hop; j++) {
      const v = x[i * hop + j];
      e += v * v;
    }
    env[i] = Math.sqrt(e / hop);
  }
  return env;
}
// back from the loudest moment of a clap to where it began (at most 30 ms)
function startOf(env, i) {
  const quiet = env[i] * 0.3;
  let k = i;
  while (k > 0 && env[k - 1] > quiet && i - k < 15) k--;
  return k;
}

// How late were the claps after the notes (times)? { ok, ms, spread, n } or { ok: false, msg, diag } with what was heard
export function clapDelay({ on, level }, times) {
  const none = { hits: times.map(() => false), level, lag: null, claps: on.length };
  if (level < 0.004) return { ok: false, msg: 'The microphone heard almost nothing.', diag: none };
  if (on.length < 6) return { ok: false, msg: 'Only ' + on.length + ' claps were heard.', diag: none };
  const first = on.find((x) => x >= times[0] - 0.25),
    lag = overallLag(on, times, first);
  // then each beat near it, following slow drift
  let centre = first != null && Math.abs(first - times[0] - lag) < 0.35 ? first - times[0] : lag;
  const offs = [];
  const hits = times.map((note) => {
    let best = null;
    for (const x of on) {
      const d = Math.abs(x - note - centre);
      if (d <= 0.12 && (best == null || d < Math.abs(best - note - centre))) best = x;
    }
    if (best == null) return false;
    offs.push(best - note);
    centre = centre * 0.7 + (best - note) * 0.3;
    return true;
  });
  const n = offs.length,
    no = (msg) => ({ ok: false, msg, n, diag: { hits, level, lag: Math.round(lag * 1000), claps: on.length } });
  if (n < 8) return no('Only ' + n + ' of the 15 claps were on the beat.');
  const ms = middle([...offs].sort((a, b) => a - b)),
    spread = middle(offs.map((o) => Math.abs(o - ms)).sort((a, b) => a - b));
  const between = on.filter((x) => x >= times[0] + lag - 0.3 && x <= times[times.length - 1] + lag + 0.3).length;
  if (n < 0.6 * between)
    return no(
      'Many claps were off the beat (' + (between - n) + ' extra). Clap once on each note, nothing in between.',
    );
  if (spread > 0.09)
    return no('The claps were not steady on the beat (they wandered by about ' + Math.round(spread * 1000) + ' ms).');
  return { ok: true, ms: Math.round(ms * 1000), spread: Math.round(spread * 1000), n };
}
// the overall lateness (0 to 1.5 s) that fits most claps. A whole beat too much or too little fits nearly as well,
// so the first clap decides which one it is
function overallLag(on, times, first) {
  let lag = 0,
    most = -1;
  for (let l = 0; l <= 1.5; l += 0.005) {
    const fit = times.filter((note) => on.some((x) => Math.abs(x - note - l) < 0.07)).length;
    if (fit > most) {
      most = fit;
      lag = l;
    }
  }
  if (first == null) return lag;
  const step = times.length > 1 ? times[1] - times[0] : 0.75;
  let pick = lag,
    near = 1e9;
  for (let j = -2; j <= 2; j++) {
    const l = lag + j * step,
      d = Math.abs(first - times[0] - l);
    if (l < -0.1 || l > 1.6 || d >= near) continue;
    near = d;
    pick = l;
  }
  return pick;
}
