// The app's shared state (S) and the short way to find an element ($). Every module that needs them imports them here.

export const $ = (s) => document.querySelector(s);

// Functions that still live in index.html and that modules need: index.html fills this once at the start.
// later: gets shorter with every part that moves out; import the function from its module instead
export const app = {};

export const S = {
  ctx: null,
  gGuide: null,
  gBack: null,
  gTake: null, // your recorded voice in an open take (3.2.42)
  takeMuted: false,
  guideBuf: null,
  backBuf: null,
  dur: 0,
  tT: null,
  tM: null, // target times (song seconds) and midi (NaN = none)
  pos: 0,
  pos0: 0,
  startAt: 0,
  playing: false,
  srcs: [],
  mic: null,
  micBuf: null,
  micHist: [],
  pts: [],
  stat: { n: 0, hit: 0, sum: 0 },
  view: { lo: 48, hi: 72 },
  loop: { a: null, b: null, on: false, lead: 0 },
  rate: 1,
  stretch: null,
  beat: null,
  snap: true,
  beatTok: 0,
  onsets: [],
  tim: { next: 0, res: new Map() },
  timStat: { n: 0, good: 0, list: [] },
  timPass: { n: 0, good: 0 },
  tPasses: [],
  takes: [],
  pending: [],
  takeNo: 0,
  review: null,
  cur: { libId: null, fromFile: false },
  curBackBlob: null,
  lyrics: [],
  tap: null,
  lyrShow: true,
  curBacks: [],
  curBackSel: -1,
  pass: { n: 0, hit: 0, sum: 0 },
  passes: [],
  ghost: [],
  win: 8,
  delay: 0.08,
  ignoreOct: false,
  wake: null,
  lastYou: NaN,
  mode: 'listen', // the tab: listen, practise or editor (js/ui/modes.js)
};

// the part a song belongs to (older songs have none: the part chosen now, else the first one)
export function partOf(x) {
  return x.part || S.part || S.parts[0];
}
