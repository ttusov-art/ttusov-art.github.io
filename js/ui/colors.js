// The page's colours, for everything that is drawn on a canvas.
import { S } from '../state.js';

// colours of the graph, read once from the page styles (re-read when the phone switches light/dark)
const COLC = new Map();
let COLCS = null;
export function colOf(k) {
  let v = COLC.get(k);
  if (v === undefined) {
    if (!COLCS) COLCS = getComputedStyle(document.documentElement);
    v = COLCS.getPropertyValue(k).trim();
    COLC.set(k, v);
  }
  return v;
}
export function colReset() {
  COLC.clear();
  COLCS = null;
  S.ovwImg = null;
  S.stripTok = (S.stripTok || 0) + 1;
}

export const laneDpr = () => Math.min(2, window.devicePixelRatio || 1); // the pitch graph is drawn at most 2× sharp: on very sharp phone screens the extra pixels cost a lot of drawing time and are not visible
