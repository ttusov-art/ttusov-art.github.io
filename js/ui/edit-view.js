// The Editor's two tools in the play row, and Edit target line on a phone (3.6.0, Tõnis's wish): the graph gets the whole screen
// and the note tools float on it, see-through (css/editor.css, "note-view"). On a laptop they stay in their rows under the graph.
// The note tools are the same elements, only moved, so their actions, disabled states and labels are set in one place.
import { S, $ } from '../state.js';

const touch = matchMedia('(pointer:coarse)');

// Edit target line and Time lyrics (3.14.0): each stays in its place and turns into its own way out, as Play turns into Pause.
// off and on, each with the full name (a laptop, a screen reader) and the short word under the picture (a phone)
const TOOLS = {
  editBtn: [
    ['Edit target line', 'Notes'],
    ['Done editing', 'Done'],
  ],
  edTimeBtn: [
    ['Time lyrics', 'Lyrics'],
    ['Stop timing', 'Stop'],
  ],
};
export function paintTool(id, on) {
  const b = $('#' + id),
    [name, short] = TOOLS[id][on ? 1 : 0];
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('.ed-name').textContent = name;
  b.querySelector('.ed-short').textContent = short;
}

// called whenever an editor opens or closes
export function paintEditView() {
  const on = S.editMode && touch.matches,
    was = document.body.classList.contains('note-view');
  if (on === was) return;
  document.body.classList.toggle('note-view', on);
  $('#edOver').hidden = !on;
  if (on) {
    $('#edOver').append($('.ed-grps'));
    window.scrollTo(0, 0); // the graph fills the screen from the top
  } else $('#editBar').prepend($('.ed-grps'));
}
