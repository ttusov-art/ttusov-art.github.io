// The ⋯ button in the play row (Practise tab, since 3.2.25): a small menu with Warm-up and Check-up.
// The two menu items keep their old ids (#warmBtn, #checkBtn), so warmup.js and checkup.js still listen to them;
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
  // a choice closes the menu; warmup.js or checkup.js then does the rest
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
