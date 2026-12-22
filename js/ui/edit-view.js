// Edit target line on a phone (3.6.0, Tõnis's wish): the graph gets the whole screen and the note tools float on it,
// see-through (css/editor.css, "note-view"). On a laptop the tools stay in their rows under the graph.
// The buttons are the same elements, only moved, so their actions, disabled states and labels are set in one place.
import { S, $ } from '../state.js';

const touch = matchMedia('(pointer:coarse)');

// moving a button in the page takes the focus away from it: give it back
function move(el, put) {
  const had = document.activeElement === el;
  put(el);
  if (had) el.focus({ preventScroll: true });
}

// called whenever an editor opens or closes
export function paintEditView() {
  const on = S.editMode && touch.matches,
    was = document.body.classList.contains('note-view');
  if (on === was) return;
  const over = $('#edOver'),
    tools = $('.ed-grps'),
    done = $('#editBtn');
  document.body.classList.toggle('note-view', on);
  over.hidden = !on;
  if (on) {
    over.append(tools);
    move(done, (b) => over.append(b));
    window.scrollTo(0, 0); // the graph fills the screen from the top
  } else {
    $('#editBar').prepend(tools);
    move(done, (b) => $('#edTimeBtn').before(b));
  }
}
