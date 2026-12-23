// Which way the pitch graph lies. Upright: time runs to the right, the keys stand on the left. On a phone held sideways
// (lane.falls, js/ui/fall-view.js) time runs upwards and the keys lie at the bottom, so the notes fall onto them.
// Everything that draws on or touches the graph works in one way only: x = time, y = pitch from the top note down, the keys
// first (x from 0 to lane.label). turn() lays the drawing down; boxOf() and evOn() lay the fingers down the same way.
import { LABELW } from '../beat.js';

export const UPRIGHT = { falls: false, label: LABELW, head: 0.3 };
// falls: the notes fall · label: how much room the keys take · head: how far the playhead is into the rest (0 = at the keys, as in
// Listen and Practise; the Editor shows a little of the past below it)
export const lane = { ...UPRIGHT };

// drawing: x = 0 becomes the bottom edge, y = 0 the right edge (high notes on the right, as on a piano). W, H: the size on screen
export function turn(c, dpr, W, H) {
  if (lane.falls) c.setTransform(0, -dpr, -dpr, 0, W * dpr, H * dpr);
  else c.setTransform(dpr, 0, 0, dpr, 0, 0);
}
// words must not be laid down (and mirrored) with the rest: write them upright at that place
export function words(c, text, x, y) {
  if (!lane.falls) {
    c.fillText(text, x, y);
    return;
  }
  c.save();
  c.translate(x, y);
  c.transform(0, -1, -1, 0, 0, 0); // the same turn again: back to upright
  c.fillText(text, 0, 0);
  c.restore();
}
// a small label at a line in time (tempo, section): right of the line, or above it at the right edge
export function lineLabel(c, text, x, y) {
  c.textAlign = lane.falls ? 'right' : 'left';
  c.textBaseline = lane.falls ? 'bottom' : 'top';
  words(c, text, x, y);
}
// where a canvas is, in the graph's own directions; goes with the places evOn() gives
export function boxOf(el) {
  const r = el.getBoundingClientRect();
  return lane.falls ? { left: 0, top: 0, width: r.height, height: r.width } : r;
}
// a finger, mouse or wheel event with its place in the graph's own directions
export function evOn(el, e) {
  if (!lane.falls) return e;
  const r = el.getBoundingClientRect();
  return {
    type: e.type,
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    button: e.button,
    timeStamp: e.timeStamp,
    ctrlKey: e.ctrlKey,
    deltaMode: e.deltaMode,
    deltaX: e.deltaX,
    deltaY: e.deltaY,
    screenY: e.screenY,
    clientX: r.bottom - e.clientY,
    clientY: r.right - e.clientX,
    preventDefault: () => e.preventDefault(),
  };
}
