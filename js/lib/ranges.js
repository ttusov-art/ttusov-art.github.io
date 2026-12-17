// The voice ranges for finding the pitch line (fmin, fmax, sr, lp) and for the microphone (mic: lowest and highest Hz).

export const RANGES = {
  low: { label: 'Low voice (bass, baritone, tenor)', fmin: 70, fmax: 700, sr: 11025, lp: 2800, mic: [70, 800] },
  high: { label: 'High voice (alto, soprano)', fmin: 140, fmax: 1100, sr: 22050, lp: 4500, mic: [140, 1200] },
};
