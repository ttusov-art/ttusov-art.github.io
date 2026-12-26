// Small things this device remembers in localStorage (settings, bookmarks, lists), read and saved in one place.
// Why one place: a save can fail (storage full, private mode). Here it is never swallowed: save() returns false and
// the page is told once, with what was not saved (mobile.md §4). No page access; the page listens with onSaveFailed().
// The song library is not here: that is IndexedDB, in storage.js.

let failed = () => {};
// fn(what): what was not saved, in words ("the bookmark")
export function onSaveFailed(fn) {
  failed = fn;
}

// the stored text, or null when there is none or it cannot be read
export function readText(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

// a stored JSON value; one that is missing, cannot be read or has the wrong shape (a list where none is expected,
// or the other way round) counts as `empty`
export function readJSON(key, empty) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v && Array.isArray(v) === Array.isArray(empty) ? v : empty;
  } catch (e) {
    return empty;
  }
}

// true = saved; on false the page has already been told
export function save(key, text, what) {
  try {
    localStorage.setItem(key, text);
    return true;
  } catch (e) {
    failed(what);
    return false;
  }
}
export const saveJSON = (key, value, what) => save(key, JSON.stringify(value), what);

export function forget(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {} // only fails without any storage: then nothing is kept anyway
}
