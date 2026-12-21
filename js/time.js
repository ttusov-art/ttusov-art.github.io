// Where the song is now, in seconds. No page access.
import { S } from './state.js';

// what you hear
export function songTime() {
  if (S.review) return S.review.song0 + (S.ctx.currentTime - S.review.at) * S.review.rate;
  return S.playing ? S.pos0 + (S.ctx.currentTime - S.startAt) * S.rate : S.pos;
}
// an open take (S.study, js/ui/takes.js) keeps the playhead inside it
export function inTake(t) {
  const k = S.study;
  return k ? Math.max(Math.max(0, k.song0), Math.min(k.song1, t)) : t;
}
// what the graph shows: a little behind, so picture and sound fit together (Picture delay)
export function visTime() {
  const t = songTime();
  return S.playing || S.review ? Math.max(0, t - (S.pdelay || 0) * (S.review ? S.review.rate : S.rate)) : t;
}
