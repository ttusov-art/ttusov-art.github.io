// The set-up guide for a newly separated song (moderator only):
// lyrics → remove other parts → smooth → tempo and beat 1 → align → play through and time the lyrics → share.
// S.setup holds which steps are done (saved with the song); null = this song has no guide.
// The next button to tap pulses gently, wherever it is; nothing opens or jumps by itself except after a step is done.
// What it still needs from index.html (setEditMode) it calls through app; the editor's buttons come through showEditor().
import { S, $, app } from '../state.js';
import { openScreen, showEditor, wayTo } from './modes.js';
import { libUpdate } from '../storage.js';
import { isOwnerPart } from '../choices.js';
import { hasBars } from '../beat.js';
import { fmtT1 } from '../lib/format.js';
import { setStatus } from './messages.js';
import { lyrTextDiffers, startTap } from './lyric-editor.js';
import { edAlign, edSmooth } from './line-tools.js';
import { markBeatOne } from './beat-editor.js';
import { toggleMet } from './metronome.js';
import { curSongName } from './open-song.js';

S.setup = null;

export function setupSave() {
  if (S.cur && S.cur.libId != null && S.setup) libUpdate(S.cur.libId, { setup: { ...S.setup } }).catch(() => {});
}

export function setupMark(k) {
  if (!S.setup || S.setup[k]) return;
  const was = setupSteps().findIndex((x) => !x.done);
  S.setup[k] = true;
  setupSave();
  paintSetup();
  // the step just finished: go on to the next one
  const st = setupSteps();
  if (was >= 0 && st[was].k === k && st[was].done) setTimeout(setupGo, 350);
}

export function setupActive() {
  return !!(S.setup && !S.setup.hidden && S.cur && S.cur.libId != null && isOwnerPart(S.curPart || S.part));
}

const scrollC = (el) => {
  if (el) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
};
function openTools() {
  showEditor();
}

// each step: k (its name in S.setup), title, done, help, btns ([label, action, tag]), go (show its controls), pulse (the button to tap next)
export function setupSteps() {
  const st = S.setup || {};
  const timed = S.lyrics.length > 0 && S.lyrics.every((l) => l.t != null);
  return [
    {
      k: 'lyrics',
      title: 'Add the lyrics',
      done: S.lyrics.length > 0,
      help: 'Tap Import from PDF and choose the lyrics PDF: the column for this part is picked and its lines are used straight away (pick another column in the Lyrics editor if it is the wrong one). No PDF? Paste the lines in the Lyrics editor, one per sung phrase, and tap Use these lines.',
      btns: [
        ['Import from PDF', () => $('#lyrPdf').click()],
        [
          'Open the Lyrics editor',
          () => {
            showEditor();
            $('#lyrPanel').open = true;
            $('#lyrPanel').scrollIntoView({ block: 'start', behavior: 'smooth' });
            setTimeout(() => $('#lyrText').focus({ preventScroll: true }), 400);
          },
        ],
      ],
      go: () => {
        showEditor();
        $('#lyrPanel').open = true;
      },
      pulse: () =>
        lyrTextDiffers && $('#lyrText').value.trim() && lyrTextDiffers() ? $('#lyrApply') : $('#lyrPdf').parentElement,
    },
    {
      k: 'cleanup',
      title: 'Remove lines from other parts',
      done: !!st.cleanup,
      help: 'Other parts singing in the background leave stray bits in the pitch line. Lower Pitch line sensitivity (Pitch line, under the graph) until the stray bits disappear but your part stays. Anything left over: select it in the editor and tap Remove. Then tap Other parts removed ✓ under the slider.',
      btns: [
        [
          'Sensitivity',
          () => {
            openTools();
            scrollC($('#gateIn'));
          },
        ],
        [
          'Open the editor',
          () => {
            showEditor();
            app.setEditMode(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
        ],
        ['Done ✓', () => setupMark('cleanup'), 'done'],
      ],
      go: openTools,
      pulse: () => (+$('#gateIn').value >= 100 ? $('#gateIn').closest('.field') : $('#gateDone')),
    },
    {
      k: 'smooth',
      title: 'Smooth the pitch line',
      done: !!st.smooth,
      help: 'Turns the wobbly sung line into clean piano-style notes.',
      btns: [
        [
          'Smooth',
          () => {
            edSmooth();
          },
        ],
      ],
      go: openTools,
      pulse: () => $('#edSmooth'),
    },
    {
      k: 'tempo',
      title: 'Confirm the tempo and beat 1',
      done: !!st.tempo && hasBars(),
      help:
        'Turn on Click and play: the clicks should sit on the beat (adjust BPM, ◀ ▶ or Tap tempo under Beat grid if not). Then put the playhead on the first beat of a bar and tap Beat 1 here; Tempo is right ✓ then appears next to it.' +
        (hasBars() ? ' Beat 1 is set' + (S.beat && S.beat.bar != null ? ' at ' + fmtT1(S.beat.bar) : '') + '.' : ''),
      btns: [
        ['Click on/off', () => toggleMet()],
        ['Beat 1 here', () => markBeatOne(), 'beat1'],
        [
          'Tempo is right ✓',
          () => {
            if (!hasBars()) {
              setStatus('Set beat 1 first: playhead on the first beat of a bar, then Beat 1 here.', true);
              return;
            }
            setupMark('tempo');
          },
          'done',
        ],
      ],
      go: openTools,
      pulse: () => (hasBars() ? $('#tempoOk') : $('#bOne')),
    },
    {
      k: 'align',
      title: 'Align to the grid',
      done: !!st.align,
      help: 'Moves every note start and end onto the beat grid you just checked.',
      btns: [
        [
          'Align to grid',
          () => {
            edAlign();
          },
        ],
      ],
      go: openTools,
      pulse: () => $('#edAlign'),
    },
    {
      k: 'timed',
      title: 'Play through: time the lyrics, fix the notes',
      done: timed && !!st.timed,
      help: 'Play the song from the start with Time lyrics and place every line where it starts (the automatic places are only a rough guess). Hear a wrong note on the way? Pause, fix it with Edit target line, and carry on. When you have been through the whole song, tap Play-through done ✓ next to Time lyrics.',
      btns: [
        [
          'Time lyrics',
          () => {
            if (!S.lyrics.length) {
              setStatus('Add the lyrics first.', true);
              return;
            }
            showEditor();
            startTap();
          },
        ],
        [
          'Done ✓',
          () => {
            if (!timed) {
              setStatus('Some lyric lines have no time yet.', true);
              return;
            }
            setupMark('timed');
          },
          'done',
        ],
      ],
      go: openTools,
      pulse: () => (S.tap ? null : timed && st.tapped ? $('#playDone') : $('#edTimeBtn')),
    },
  ];
}

// the next button to tap pulses gently, wherever it is
export function setupPulse() {
  document.querySelectorAll('.setup-pulse').forEach((e) => e.classList.remove('setup-pulse', 'next-step'));
  const act = setupActive();
  const steps = act ? setupSteps() : [];
  const n = steps.find((x) => !x.done);
  // the step's "done" button sits right next to its control
  $('#gateDoneRow').hidden = !(n && n.k === 'cleanup');
  $('#tempoOk').hidden = !(n && n.k === 'tempo' && hasBars());
  $('#playDone').hidden = !(
    n &&
    n.k === 'timed' &&
    S.setup.tapped &&
    !S.tap &&
    S.lyrics.length &&
    S.lyrics.every((l) => l.t != null)
  );
  if (!act) return;
  const el = n ? n.pulse && n.pulse() : S.setup.shared ? null : $('#shareMake');
  if (!el) return;
  el.classList.add('setup-pulse', 'next-step');
  // tucked away? the way to it pulses too: its tab, the Songs or Settings button, or the closed panel's title
  const add = (e) => e && e.classList.add('setup-pulse', 'next-step');
  add(wayTo(el));
  const d = el.closest('details');
  if (d && !d.open) add(d.querySelector('summary'));
}

// show the next step's controls and bring its pulsing button into view
export function setupGo() {
  if (!setupActive()) return;
  const n = setupSteps().find((x) => !x.done);
  if (n && n.go) n.go();
  setupPulse();
  const el = document.querySelector('.setup-pulse'),
    fold = el && el.closest('details');
  if (fold) fold.open = true;
  if (el && el.offsetParent) scrollC(el);
  else if (!n) {
    openScreen('settings');
    scrollC($('#shareMake'));
  }
}

export function paintSetup() {
  const box = $('#setupBox');
  if (!box) return;
  const own = S.cur && S.cur.libId != null && isOwnerPart(S.curPart || S.part);
  if (!own || !S.setup || S.setup.hidden) {
    box.hidden = true;
    setupPulse();
    return;
  }
  box.hidden = false;
  $('#setupName').textContent = curSongName() || 'this song';
  const steps = setupSteps();
  const next = steps.findIndex((x) => !x.done);
  const ol = $('#setupSteps');
  ol.innerHTML = '';
  steps.forEach((x, i) => {
    const li = document.createElement('li');
    li.className = x.done ? 'done' : i === next ? 'next' : '';
    li.innerHTML =
      '<div class="st-head"><span class="st-n">' +
      (x.done ? '✓' : i + 1) +
      '</span><span></span></div><div class="st-body"><span class="small"></span><div class="row"></div></div>';
    li.querySelector('.st-head span:last-child').textContent = x.title;
    li.querySelector('.st-body .small').textContent = x.help;
    x.btns.forEach(([lab, fn, tag], j) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = lab;
      if (j === 0) b.className = 'primary';
      if (tag === 'beat1') b.dataset.beat1 = '1';
      if (tag && i === next) b.dataset.sk = tag;
      b.addEventListener('click', fn);
      li.querySelector('.st-body .row').appendChild(b);
    });
    // a done step opens and closes with a tap, to read it again
    if (x.done) {
      li.addEventListener('click', () => {
        li.classList.toggle('next');
      });
    }
    ol.appendChild(li);
  });
  // all steps done: the last one is sharing
  if (next < 0) {
    const sh = !!S.setup.shared;
    const li = document.createElement('li');
    li.className = 'next';
    li.innerHTML =
      '<div class="st-head"><span class="st-n">' +
      (sh ? '✓' : '★') +
      '</span><span>' +
      (sh ? 'Share file made' : 'All set: share it') +
      '</span></div><div class="st-body"><span class="small">' +
      (sh
        ? "Last step: upload the file to Dropbox and replace the old one of the same name. The choir's link stays the same and their apps offer the update."
        : 'Make the share file for this part and upload it, so the choir gets the song.') +
      '</span><div class="row"><button type="button"' +
      (sh ? '' : ' class="primary"') +
      '>Go to sharing</button></div></div>';
    li.querySelector('button').addEventListener('click', () =>
      $('#shareMake').scrollIntoView({ block: 'center', behavior: 'smooth' }),
    );
    ol.appendChild(li);
  }
  setupPulse();
}

function setupStart() {
  if (!S.cur || S.cur.libId == null) {
    setStatus('Open a song from the library first.', true);
    return;
  }
  S.setup = { ...(S.setup || {}), hidden: false };
  setupSave();
  paintSetup();
  openScreen('settings');
  $('#setupBox').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

export function initSetupGuide() {
  $('#gateDone').addEventListener('click', () => setupMark('cleanup'));
  $('#tempoOk').addEventListener('click', () => setupMark('tempo'));
  $('#playDone').addEventListener('click', () => setupMark('timed'));
  document.addEventListener('toggle', () => setupPulse(), true); // a panel opened or closed: move the set-up pulse
  $('#setupShow').addEventListener('click', setupStart);
  $('#setupHide').addEventListener('click', () => {
    if (S.setup) {
      S.setup.hidden = true;
      setupSave();
      paintSetup();
      setStatus(
        'Set-up guide hidden. The Set-up guide button in the moderator tools in the Editor tab brings it back.',
      );
    }
  });
}
