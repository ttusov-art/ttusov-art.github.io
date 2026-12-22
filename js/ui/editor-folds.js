// The folded parts of the Editor tab (Pitch line, Beat grid, Lyrics editor): this device remembers which ones you opened
// (3.2.55). Only your own taps count; when the set-up guide opens one, that is not remembered.
import { readJSON, saveJSON } from '../prefs.js';

const KEY = 'pc-ed-open';

export function initEditorFolds() {
  const folds = [...document.querySelectorAll('details.ed-sec')],
    open = readJSON(KEY, []);
  for (const d of folds) {
    if (open.includes(d.id)) d.open = true;
    // the click comes before it opens or closes: look a moment later
    d.querySelector('summary').addEventListener('click', () =>
      setTimeout(() => saveJSON(KEY, folds.filter((x) => x.open).map((x) => x.id), 'which parts of the Editor are open'), 0),
    );
  }
}
