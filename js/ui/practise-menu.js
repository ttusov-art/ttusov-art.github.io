// The ⋯ button in the play row (Practise tab, since 3.2.25): a small menu with Warm-up, Check-up, Intervals (3.12.7) and Key (3.2.26).
// The menu items keep their own ids (#warmBtn, #checkBtn, #pracInts, #pracKey); warmup.js, checkup.js, piano.js and key-view.js listen to them;
// this file only opens and closes the menu.
import { $ } from '../state.js';

const isOpen = () => !$('#pracMenu').hidden;

export function closePracMenu() {
  $('#pracMenu').hidden = true;
  $('#pracMore').setAttribute('aria-expanded', 'false');
}

function openPracMenu() {
  $('#pracMenu').hidden = false;
  $('#pracMore').setAttribute('aria-expanded', 'true');
  $('#warmBtn').focus();
}

export function initPracMenu() {
  $('#pracMore').addEventListener('click', (e) => {
    e.stopPropagation(); // the click below on document would close it again at once
    if (isOpen()) closePracMenu();
    else openPracMenu();
  });
  // a choice closes the menu; the file of that choice then does the rest
  for (const b of $('#pracMenu').querySelectorAll('button')) b.addEventListener('click', closePracMenu);
  // a touch anywhere else closes it. On pointerdown and before anyone else (capture): the graph keeps its
  // touches to itself, so no click would come from there
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (isOpen() && !e.target.closest('#pracMenu, #pracMore')) closePracMenu();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    closePracMenu();
    $('#pracMore').focus();
  });
}
