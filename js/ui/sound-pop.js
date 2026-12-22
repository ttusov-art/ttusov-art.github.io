// The sound pop-up: a tap on Voice, Backing, Tone, Click or You (an open take) on the graph opens it, with that sound's on/off and its volume (3.2.37).
// The volume sliders (#volGuide, #volBack, #volTone, #volMet; #volTake since 3.2.42) live here since 3.2.37; before, they were in Settings → Volume.
// Their own 'input' listeners (index.html, metronome.js) still show the %, set the gains and save the volume (pc-vol… keys).
import { $ } from '../state.js';

// which sound, its switch on the graph, its name, and a line about it
const SOUNDS = {
  guide: { btn: 'guideBtn', name: 'Voice', note: 'Your part, sung.' },
  back: { btn: 'backBtn', name: 'Backing', note: 'The other parts and the accompaniment.' },
  tone: { btn: 'toneBtn', name: 'Tone', note: 'A clean tone on the target note. The keys on the left follow this volume too.' },
  met: { btn: 'metBtn', name: 'Click', note: 'A click on every beat; beat 1 is higher.' },
  take: { btn: 'takeBtn', name: 'You', note: 'Your recorded voice in this take.' },
};

let fns = null; // per sound: on() says whether it sounds, toggle() turns it on or off (given by index.html)
let open = null; // the sound whose pop-up is open, or null

function pop() {
  return $('#sndPop');
}

// draw the pop-up for the open sound (also called when a sound is turned on or off elsewhere)
export function paintSoundPop() {
  if (!open || !fns) return;
  const on = fns[open].on();
  $('#sndName').textContent = SOUNDS[open].name;
  $('#sndState').textContent = on ? 'on' : 'off';
  const sw = $('#sndSwitch');
  sw.textContent = on ? 'Turn off' : 'Turn on';
  sw.setAttribute('aria-label', (on ? 'Turn off ' : 'Turn on ') + SOUNDS[open].name);
  sw.classList.toggle('is-off', !on);
  $('#sndNote').textContent = SOUNDS[open].note;
  pop()
    .querySelectorAll('.snd-row')
    .forEach((r) => (r.hidden = r.dataset.snd !== open));
}

export function closeSoundPop() {
  if (!open) return false;
  $('#' + SOUNDS[open].btn).setAttribute('aria-expanded', 'false');
  open = null;
  pop().hidden = true;
  return true;
}

function openSoundPop(k) {
  if (open) $('#' + SOUNDS[open].btn).setAttribute('aria-expanded', 'false');
  open = k;
  pop().hidden = false;
  $('#' + SOUNDS[k].btn).setAttribute('aria-expanded', 'true');
  paintSoundPop();
}

// called once at the start, with { guide, back, tone, met, take }: each { on(), toggle() }
export function initSoundPop(given) {
  fns = given;
  Object.entries(SOUNDS).forEach(([k, s]) => {
    $('#' + s.btn).addEventListener('click', (e) => {
      e.stopPropagation();
      if (open === k) closeSoundPop();
      else {
        openSoundPop(k);
        if (e.detail === 0) pop().querySelector('.snd-row:not([hidden]) input').focus(); // opened with Enter or Space: arrow keys set the volume
      }
    });
  });
  $('#sndSwitch').addEventListener('click', () => {
    if (!open) return;
    fns[open].toggle();
    paintSoundPop();
  });
  // moving the slider of a sound that is off turns it on: you want to hear what you set
  pop().addEventListener('input', (e) => {
    if (!open || !e.target.matches('input[type=range]')) return;
    if (!fns[open].on() && +e.target.value > 0) fns[open].toggle();
    paintSoundPop();
  });
  pop().addEventListener('click', (e) => e.stopPropagation());
  // a touch or click anywhere else closes it (capture: the graph keeps its touches to itself, CLAUDE.md traps)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (open && !e.target.closest('#sndPop, .lane-snd')) closeSoundPop();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      const btn = $('#' + SOUNDS[open].btn);
      closeSoundPop();
      btn.focus();
    } else if (e.key === ' ') closeSoundPop(); // Space (play / pause) closes it too, as with Speed
  });
}
