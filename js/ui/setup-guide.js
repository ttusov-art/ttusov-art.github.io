// Setting up a newly separated song (moderator only): which steps there are, which are done, and what Next still needs.
// lyrics → other parts → smooth → tempo and beat 1 → align → play through. The screen that shows them is js/ui/wizard.js.
// S.setup holds which steps are done or skipped (saved with the song); null = this song was never set up here.
import { S } from '../state.js';
import { libUpdate } from '../storage.js';
import { isOwnerPart } from '../choices.js';
import { hasBars } from '../beat.js';
import { fmtT1 } from '../lib/format.js';
import { setStatus } from './messages.js';
import { paintWizard } from './wizard.js';

S.setup = null;

export function setupSave() {
  if (S.cur && S.cur.libId != null && S.setup)
    libUpdate(S.cur.libId, { setup: { ...S.setup } }).catch(() =>
      setStatus('Couldn’t save which steps are done on this device. Your changes to the song are saved separately.', true),
    );
}

// a step is done: it stays where it is (you see the result first), and Next becomes the teal button
export function setupMark(k) {
  if (!S.setup || S.setup[k]) return;
  S.setup[k] = true;
  if (S.setup.skipped) delete S.setup.skipped[k];
  setupSave();
  paintSetup();
}

export function setupActive() {
  return !!(S.setup && S.cur && S.cur.libId != null && isOwnerPart(S.curPart || S.part));
}

// each step: k (its name in S.setup), title and short (for the strip), help, done, ready (nothing more to do here: Next is
// teal), needs (why Next can't go on yet, with the way out; '' = it can)
export function setupSteps() {
  const st = S.setup || {},
    skipped = st.skipped || {},
    lines = S.lyrics.length,
    untimed = S.lyrics.filter((l) => l.t == null).length,
    bars = hasBars();
  const steps = [
    {
      k: 'lyrics',
      short: 'Lyrics',
      title: 'Add the lyrics',
      help: 'Import the lyrics PDF: the column for this part is picked by itself. No PDF? Type or paste the lines below, one line per sung phrase.',
      done: lines > 0,
      ready: lines > 0,
      needs: lines ? '' : 'There are no lyrics yet. Import a PDF or type the lines, or tap Skip this step.',
    },
    {
      k: 'cleanup',
      short: 'Other parts',
      title: 'Remove the other parts',
      help: 'Other singers in the background leave stray bits in the pitch line. Lower the sensitivity until they are gone but your part stays. Remove what is left with Edit target line. Nothing stray? Then just go on.',
      done: !!st.cleanup,
      ready: true,
      needs: '',
    },
    {
      k: 'smooth',
      short: 'Smooth',
      title: 'Smooth the pitch line',
      help: 'Turns the wobbly sung line into clean notes, like on a piano.',
      done: !!st.smooth,
      ready: !!st.smooth,
      needs: st.smooth ? '' : 'Tap Smooth first, or Skip this step.',
    },
    {
      k: 'tempo',
      short: 'Tempo',
      title: 'Check the tempo and beat 1',
      help:
        'Turn on the click and play: it should sit on the beat. If not, change the tempo or move the grid. Then put the playhead on the first beat of a bar and tap Beat 1 here.' +
        (bars ? ' Beat 1 is set' + (S.beat && S.beat.bar != null ? ' at ' + fmtT1(S.beat.bar) : '') + '.' : ''),
      done: !!st.tempo && bars,
      ready: bars,
      needs: bars
        ? ''
        : 'Set beat 1 first: put the playhead on the first beat of a bar, then tap Beat 1 here. Or skip this step.',
    },
    {
      k: 'align',
      short: 'Align',
      title: 'Align the notes to the beat',
      help: 'Moves every note start and end onto the beat grid you just checked.',
      done: !!st.align,
      ready: !!st.align,
      needs: st.align ? '' : 'Tap Align to grid first, or Skip this step.',
    },
    {
      k: 'timed',
      short: 'Play through',
      title: 'Play through the whole song',
      help: lines
        ? 'Tap Time lyrics, play the song, and place every line where it starts (the places now are only a rough guess). Hear a wrong note? Pause and fix it with Edit target line.'
        : 'Play the song from the start. Hear a wrong note? Pause and fix it with Edit target line. There are no lyrics to time.',
      done: !!st.timed && !untimed,
      ready: !untimed && (!!st.tapped || !lines),
      needs: untimed
        ? untimed + (untimed === 1 ? ' line has' : ' lines have') + ' no time yet. Tap Time lyrics to place the rest, or skip this step.'
        : '',
    },
  ];
  for (const x of steps) x.skipped = !x.done && !!skipped[x.k];
  return steps;
}

// the first step that is neither done nor skipped; null = all through
export const setupNext = () => setupSteps().find((x) => !x.done && !x.skipped) || null;

export function setupSkip(k) {
  if (!S.setup) return;
  S.setup.skipped = { ...S.setup.skipped, [k]: true };
  setupSave();
}
// Undo in a step: it has to be done again
export function setupUnmark(k) {
  if (!S.setup || !S.setup[k]) return;
  delete S.setup[k];
  setupSave();
  paintSetup();
}

// something changed that a step looks at (the lyrics, the beat, the line, another song)
export function paintSetup() {
  paintWizard();
}
