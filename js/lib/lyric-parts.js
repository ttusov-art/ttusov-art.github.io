// A lyric line that is too long for one line on the screen is shown in parts, one after the other, so the lyrics bar
// always keeps one line (3.2.3). No page here: the caller says what fits (it measures the text), so this is unit tested.

// Split a line at spaces into as few parts as fit, with parts of about the same length.
// fits(text) answers whether a text fits on one line. A single word that is too long stays a part of its own.
export function splitToFit(text, fits) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || fits(words.join(' '))) return [words.join(' ')];
  for (let k = 2; k <= words.length; k++) {
    const parts = balanced(words, k);
    if (parts.every((p) => fits(p) || !p.includes(' '))) return parts;
  }
  return words;
}

// k parts of about the same number of letters: each break goes at the space nearest to its share of the line
function balanced(words, k) {
  const total = words.join(' ').length;
  const parts = [];
  let from = 0;
  let done = 0; // letters (with spaces) used so far
  for (let n = 1; n < k; n++) {
    const goal = (total * n) / k;
    let to = from + 1; // at least one word in each part
    let len = done + words[from].length;
    // take the next word while that brings the break nearer to the goal, and leave a word for each later part
    while (to < words.length - (k - n) && Math.abs(len + 1 + words[to].length - goal) < Math.abs(len - goal)) {
      len += 1 + words[to].length;
      to++;
    }
    parts.push(words.slice(from, to).join(' '));
    done = len + 1;
    from = to;
  }
  parts.push(words.slice(from).join(' '));
  return parts;
}

// When each part starts. The line is sung from start to end; onsets are the note starts of the song (times in s).
// A part starts at the note that matches its first word: with 8 notes and 4 words, the 3rd word starts at the 5th note.
// Without enough notes the time is shared out by the number of words.
export function partStarts(parts, start, end, onsets) {
  const counts = parts.map((p) => p.split(/\s+/).length);
  const words = counts.reduce((a, b) => a + b, 0);
  const notes = (onsets || []).filter((t) => t >= start - 0.05 && t < end);
  const starts = [];
  let before = 0;
  for (const c of counts) {
    if (!starts.length) starts.push(start);
    else if (notes.length >= parts.length) starts.push(notes[Math.min(notes.length - 1, Math.round((notes.length * before) / words))]);
    else starts.push(start + ((end - start) * before) / words);
    before += c;
  }
  return starts;
}

// which part is being sung at time now
export function partAt(starts, now) {
  let k = 0;
  while (k + 1 < starts.length && now >= starts[k + 1]) k++;
  return k;
}
