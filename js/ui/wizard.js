// The new-song wizard (moderator, 3.8.0): one step at a time on the whole screen: choose the song, separate it, then the
// set-up steps of js/ui/setup-guide.js, and sharing at the end. Its page is #wizTop, #wizBody and #wizNav in index.html,
// its look css/wizard.css (body.wizard; body.wiz-plain = a page without the graph).
// The graph is the real one, and the controls of a step are the Editor's own (borrow): they are moved here while the step
// shows and go back to their place afterwards, so there is only one of each.
import { S, $ } from '../state.js';
import { rangeKey, partRanges, defaultRange } from '../ranges.js';
import { edAlign, edSmooth } from './line-tools.js';
import { applyLyricText, lyrPendingCheck, lyrTextDiffers } from './lyric-editor.js';
import { edUndo, leaveEditor } from './edits.js';
import { importLyricsPdf } from './sheet-pdf.js';
import { cancelSeparation, separateSong } from './separate.js';
import { curSongName } from './open-song.js';
import { closeScreen, openScreen, showEditor } from './modes.js';
import { paintFall } from './fall-view.js';
import { dlg, setStatus } from './messages.js';
import { reviewBlocks } from './review.js';
import { setPart, setPartRange } from './library.js';
import { setupActive, setupMark, setupNext, setupSave, setupSkip, setupSteps, setupUnmark } from './setup-guide.js';
import { stop } from './player.js';
import { toggleMet } from './metronome.js';

const STEP_KEYS = ['lyrics', 'cleanup', 'smooth', 'tempo', 'align', 'timed'];
const PAGES = ['song', 'sep', ...STEP_KEYS, 'share'];
const GRAPH = ['cleanup', 'smooth', 'tempo', 'align', 'timed']; // the pages that show the graph
const BORROW = {
  lyrics: ['#lyrPdfBtn', '#lyrPdfRow', '#lyrText', '#lyrPending', '#lyrApply'],
  cleanup: ['.gate-field'],
  tempo: ['#beatRow'],
};
const OWN_PAGES = {
  song: {
    short: 'Song',
    title: 'Choose the song',
    help: 'A recording of one part, for example an MP3. The app takes the voice out of it and finds its pitch line.',
  },
  sep: {
    short: 'Separate',
    title: 'Separate the voice',
    help: 'Keep this page open and the screen on. On a laptop this takes a few minutes, on a phone much longer.',
  },
  share: { short: 'Share', title: 'Share the song', help: '' },
};

let at = null; // the page that shows; null = the wizard is closed
let file = null; // the song file you chose
let pdf = null; // the lyrics PDF you chose with it
let moving = false; // Next or Back waits for an answer: a second press does nothing
let lent = []; // [element, the mark that keeps its place]

export const wizardOpen = () => at !== null;

function giveBack() {
  for (const [el, mark] of lent.reverse()) mark.replaceWith(el);
  lent = [];
}
function borrow(page) {
  const slot = document.querySelector('.wiz-page[data-page="' + page + '"] .wiz-slot');
  for (const sel of BORROW[page] || []) {
    const el = $(sel),
      mark = document.createComment('in the wizard');
    el.before(mark);
    slot.append(el);
    lent.push([el, mark]);
  }
}

function show(page) {
  giveBack();
  at = page;
  borrow(page);
  document.body.classList.add('wizard');
  paintFall();
  document.body.classList.toggle('wiz-plain', !GRAPH.includes(page));
  document.body.dataset.wiz = page;
  for (const id of ['wizTop', 'wizBody', 'wizNav']) $('#' + id).hidden = false;
  for (const p of document.querySelectorAll('.wiz-page')) p.hidden = p.dataset.page !== page;
  say('');
  if (page === 'lyrics') lyrPendingCheck(false);
  paintWizard();
  window.scrollTo(0, 0);
  $('#wizTitle').focus({ preventScroll: true });
}

function close() {
  if (!wizardOpen()) return;
  giveBack();
  at = null;
  file = pdf = null;
  document.body.classList.remove('wizard', 'wiz-plain', 'wiz-ready');
  paintFall();
  delete document.body.dataset.wiz;
  for (const id of ['wizTop', 'wizBody', 'wizNav']) $('#' + id).hidden = true;
  paintWizard();
}

// the wizard's own message line, for pages without the graph (there the status line is out of sight)
function say(text, warn) {
  const el = $('#wizMsg');
  el.textContent = text;
  el.classList.toggle('warn', !!warn);
}

// ----- painting -----
export function paintWizard() {
  paintEntries();
  if (!wizardOpen()) return;
  // another song, or this one is gone: its steps have nothing to do with the page that shows
  if (STEP_KEYS.includes(at) && !setupActive()) return close();
  const steps = setupSteps(),
    step = steps.find((x) => x.k === at),
    page = step || OWN_PAGES[at],
    here = PAGES.indexOf(at),
    fresh = at === 'song' || at === 'sep';
  $('#wizCount').textContent = 'Step ' + (here + 1) + ' of ' + PAGES.length;
  $('#wizSong').textContent = at === 'song' ? 'New song' : at === 'sep' ? $('#sepName').textContent : curSongName() || '';
  $('#wizTitle').textContent = page.title;
  $('#wizHelp').textContent = at === 'share' ? shareHelp(steps) : page.help;
  $('#wizSteps').replaceChildren(
    ...PAGES.map((k, i) => {
      const s = steps.find((x) => x.k === k),
        li = document.createElement('li'),
        done = s ? !fresh && s.done : k === 'share' ? !fresh && !!S.setup?.shared : i < here,
        skipped = !fresh && !!s && s.skipped,
        n = document.createElement('span');
      n.className = 'wiz-n';
      n.textContent = done ? '✓' : skipped ? '–' : i + 1;
      li.className = done ? 'done' : skipped ? 'skipped' : '';
      if (i === here) li.setAttribute('aria-current', 'step');
      li.append(n, ' ' + (s || OWN_PAGES[k]).short);
      if (skipped) li.title = 'Skipped';
      return li;
    }),
  );
  paintNav(step);
  for (const b of document.querySelectorAll('.wiz-undo')) b.disabled = !S.undo.length;
  if (at === 'timed') {
    const n = S.lyrics.filter((l) => l.t != null).length;
    $('#wizTimed').textContent = S.lyrics.length ? n + ' of ' + S.lyrics.length + ' lines have a time.' : '';
  }
}

function paintNav(step) {
  const back = $('#wizBack'),
    skip = $('#wizSkip'),
    next = $('#wizNext'),
    busy = S.sep.busy;
  let ready = !!step && step.ready;
  if (at === 'song') ready = !!file;
  if (at === 'sep') ready = !busy && setupActive();
  if (at === 'share') ready = !!S.setup?.shared;
  back.hidden = at === 'song' || at === 'lyrics' || (at === 'sep' && (busy || ready));
  skip.hidden = !step || step.done || at === 'cleanup'; // nothing has to be done in Other parts: Next is enough there
  next.hidden = at === 'sep' && !ready;
  next.textContent = at === 'song' ? 'Separate the song' : at === 'share' ? 'Finish' : 'Next';
  next.classList.toggle('primary', ready);
  document.body.classList.toggle('wiz-ready', ready);
  // one teal button at a time: the step's own action until it is done, then Next
  $('#wizSmooth').classList.toggle('primary', !ready);
  $('#wizAlign').classList.toggle('primary', !ready);
  $('#wizShare').classList.toggle('primary', !ready);
}

function shareHelp(steps) {
  if (S.setup?.shared)
    return 'The share file is made. Upload it to Dropbox and replace the old one of the same name: the choir’s link stays the same and their apps offer the update.';
  const left = steps.filter((x) => !x.done).map((x) => x.short);
  return (
    (left.length ? 'Not done: ' + left.join(', ') + '. Back takes you there. ' : 'The song is ready. ') +
    'Make the share file for this part so the choir gets it. More new songs? Set them up first, then make one share file for all.'
  );
}

// the ways in: Continue set-up in Admin, and the button above the Editor's tools
function paintEntries() {
  const act = setupActive(),
    next = act ? setupNext() : null,
    going = !!next && !S.setup.hidden;
  $('#setupShow').textContent = going ? 'Continue set-up: ' + next.short : 'Set-up wizard';
  $('#setupCont').hidden = !going;
  if (going) $('#setupCont').textContent = 'Continue set-up of ' + (curSongName() || 'this song');
}

// ----- Back, Skip, Next, Close -----
// an open editor closes first. Edits are what these steps are for, so there is no "Keep your edits?" (Undo is on the page)
async function leaveStep() {
  if (S.playing) stop();
  S.edSnap = null;
  return leaveEditor('going on');
}
async function move(page) {
  if (await leaveStep()) show(page);
}
const beside = (d) => PAGES[PAGES.indexOf(at) + d];

async function next() {
  if (at === 'song') return void startSeparation(); // not waited for: Close must work while it runs
  if (at === 'share') return close();
  const k = at;
  if (k === 'lyrics' && $('#lyrText').value.trim() && lyrTextDiffers()) {
    applyLyricText(); // typed lines are used, as when you start timing them
    lyrPendingCheck(false);
  }
  const step = setupSteps().find((x) => x.k === k);
  if (step && step.needs) return setStatus(step.needs, true);
  if (!(await leaveStep())) return;
  if (step && k !== 'lyrics') setupMark(k); // lyrics: done as soon as there are lines
  show(beside(1));
}
async function skip() {
  if (!(await leaveStep())) return;
  setupSkip(at);
  show(beside(1));
}
const once = (fn) => async () => {
  if (moving) return;
  moving = true;
  try {
    await fn();
  } finally {
    moving = false;
  }
};

async function askClose() {
  if (S.sep.busy) {
    const r = await dlg({
      title: 'Stop separating this song?',
      html: '<p class="kv-sub">It is not finished. If you stop now, you start again from the beginning.</p>',
      buttons: [
        { label: 'Keep separating', value: null, primary: true },
        { label: 'Stop separating', value: 'stop' },
      ],
    });
    if (r.value !== 'stop') return;
    if (S.sep.busy) cancelSeparation();
  } else if (!(await leaveStep())) return;
  const unfinished = setupActive() && setupNext();
  close();
  if (unfinished) setStatus('Set-up closed. Everything is saved: go on with Continue set-up in the Editor tab.');
}
// Back (the phone's button) and Esc: true when the wizard was open
export function wizardBack() {
  if (!wizardOpen()) return false;
  closeWizard();
  return true;
}
const closeWizard = once(askClose);

// ----- page 1 and 2: a new song -----
async function openNew() {
  if (S.sep.busy) return openAt('sep');
  if (reviewBlocks() || !(await leaveEditor('adding a new song'))) return;
  if (S.playing) stop();
  file = pdf = null;
  $('#wizName').value = '';
  $('#wizPart').replaceChildren(...S.parts.map((n) => new Option(n, n)));
  $('#wizPart').value = S.part;
  $('#wizRange').value = rangeKey(S.part);
  paintFiles();
  openAt('song');
}
function openAt(page) {
  closeScreen();
  showEditor();
  show(page);
}
function paintFiles() {
  $('#wizFileName').textContent = file ? file.name : 'or drop the file here';
  $('#wizPdfName').textContent = pdf ? pdf.name : 'optional; you can also add them later';
}
export const nameOf = (f) => f.name.replace(/\.(mp3|m4a|wav|ogg|aac|flac)$/i, '').replace(/_/g, ' ');
function takeFile(f) {
  if (!f) return;
  if (/\.pdf$/i.test(f.name)) pdf = f;
  else {
    const name = $('#wizName'),
      own = name.value.trim() && !(file && name.value === nameOf(file)); // a name you typed stays
    if (!own) name.value = nameOf(f);
    file = f;
  }
  say('');
  paintFiles();
  paintWizard();
}
async function startSeparation() {
  const name = $('#wizName').value.trim(),
    part = $('#wizPart').value,
    range = $('#wizRange').value;
  if (!file) return say('Choose a song file first.', true);
  if (!name) return say('Give the song a name first.', true);
  if (part !== S.part) setPart(part);
  if (range !== rangeKey(part)) setPartRange(range);
  const words = pdf;
  $('#sepName').textContent = name;
  const run = separateSong(file, name);
  show('sep');
  separated(await run, words);
}
// result: 'kept', 'open' (not kept in the library), or null (stopped or cancelled)
async function separated(result, words) {
  if (at !== 'sep' || S.sep.busy) return; // closed meanwhile, or a newer one is running
  if (result === 'open') return close();
  if (result === 'kept' && words) {
    say('Reading the lyrics PDF…');
    await importLyricsPdf(words);
  }
  paintWizard();
}

// ----- an open song -----
function openSetup() {
  if (!S.cur || S.cur.libId == null) {
    setStatus('Open a song from the library first.', true);
    return;
  }
  if (reviewBlocks()) return;
  S.setup = { ...(S.setup || {}), hidden: false };
  setupSave();
  const n = setupNext();
  openAt(n ? n.k : 'share');
}

function goShare() {
  const part = S.curPart || S.part;
  close();
  if (part !== S.part) setPart(part);
  openScreen('admin');
  const b = $('#shareMake');
  b.classList.add('next-step');
  b.addEventListener('click', () => b.classList.remove('next-step'), { once: true });
  setTimeout(() => b.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
}

export function initWizard() {
  const on = (sel, fn) => $(sel).addEventListener('click', fn);
  on('#wizNew', once(openNew));
  on('#wizAgain', once(openNew));
  on('#setupCont', openSetup);
  on('#setupShow', openSetup);
  on('#wizClose', closeWizard);
  on('#wizBack', once(() => move(beside(-1))));
  on('#wizSkip', once(skip));
  on('#wizNext', once(next));
  on('#wizSmooth', edSmooth);
  on('#wizAlign', edAlign);
  on('#wizClick', () => toggleMet());
  on('#wizShare', goShare);
  on('#sepCancel', () => {
    if (at === 'sep') show('song'); // the file, name and part are still there
  });
  for (const b of document.querySelectorAll('.wiz-undo'))
    b.addEventListener('click', () => {
      edUndo();
      if (at === 'smooth' || at === 'align') setupUnmark(at);
      paintWizard();
    });
  for (const [sel, kind] of [
    ['#sepFile', 'song'],
    ['#wizPdf', 'pdf'],
  ])
    $(sel).addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f && kind === 'pdf' && !/\.pdf$/i.test(f.name)) say('That is not a PDF. Choose the lyrics as a PDF file.', true);
      else takeFile(f);
      e.target.value = '';
    });
  $('#wizPart').addEventListener('change', (e) => {
    $('#wizRange').value = partRanges()[e.target.value] || defaultRange(e.target.value);
  });
  // drop a song or a PDF anywhere on the first page; on the other pages a dropped file must not replace the app
  document.addEventListener('dragover', (e) => wizardOpen() && e.preventDefault());
  document.addEventListener('drop', (e) => {
    if (!wizardOpen()) return;
    e.preventDefault();
    if (at === 'song') for (const f of e.dataTransfer.files) takeFile(f);
  });
  // pages without the graph: what the app says there
  new MutationObserver(() => {
    if (wizardOpen() && document.body.classList.contains('wiz-plain') && at !== 'song')
      say($('#status').textContent, $('#status').classList.contains('warn'));
  }).observe($('#status'), { childList: true, characterData: true, subtree: true });
  // Enter: Next (not in the lyrics box, on a button or in a pick list); Esc: Close (first the editor's own Esc)
  document.addEventListener('keydown', (e) => {
    if (!wizardOpen() || e.defaultPrevented || !$('#dlgView').hidden || S.editMode || S.tap) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (['sndPop', 'spdPop'].some((id) => !$('#' + id).hidden)) return;
    const el = document.activeElement,
      tag = el ? el.tagName : '';
    if (e.key === 'Enter' && (el === $('#wizName') || !/^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test(tag))) {
      if ($('#wizNext').hidden) return;
      e.preventDefault();
      $('#wizNext').click();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) el.blur();
      else closeWizard();
    }
  });
}
