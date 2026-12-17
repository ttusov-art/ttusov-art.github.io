# TODO: Part Coach

What does not fit the phone standard yet is in `docs/STATUS.md`.

## Next
- Split `index.html` further, with tests first. Out so far: `js/lib/`, `js/storage.js`, `js/inbox.js`, `js/share.js`,
  `js/state.js`, the full-screen piano (`js/ui/piano*.js`, `css/piano.css`), reviewing (`js/ui/review.js` and its neighbours), suggesting (`js/ui/suggest.js`, `approver-request.js`),
  sharing (`js/ui/share-file.js`, `share-links.js`, `updates.js`, `js/choices.js`), sound and microphone (`js/sound.js`, `js/mic.js`),
  the note and lyric editors (`js/ui/edits.js`, `note-editor.js`, `line-tools.js`, `lyric-editor.js`, `repeats.js`).
  Next: the beat grid and the key (tempo sections, Tap tempo, detection), then drawing.

## To check by hand
- iPhone: open once online, then flight mode, close and open again (Android: works, 17/12/2026).
- Laptop: separate a song once (its model file is now kept by `js/storage.js`).
- Moderator device: Check inbox once (since 3.0.4).
- Phone: edit a note, choose another song: the app asks about the edits and closes the editor (since 3.0.11).
- Phone: opening a part link such as `?tenor` says everything is up to date (since 3.0.4).
- Moderator device: review one real suggestion, and during it try to open another song: it should say to finish first (since 3.0.6).

## Ideas
- Lyrics: rewording a line and adding one next to it in the same go can give the old time to the new line (`alignLines` in `js/lib/diff.js` pairs them by place, not by how similar they are).
- The functions modules still borrow from index.html are listed in `app` (`js/state.js`, marked `later:`); the list gets shorter with every part that moves out.
- Piano on an upright phone: the Intervals button is off the right edge (the bottom row scrolls sideways); wrap it onto a second row.
- Cleanup: the rest of the old Analyse feature (`ANA`, `anaRun`, `anaKey`, `anaHist`, `anaShow`, `#anaBox`): nothing opens it any more, but two texts still mention Analyse. `python3 tests/check_code.py` lists more unused names.
- `js/storage.js` opens the database anew for every read and write; one shared connection would be lighter.
- `fmtT1` shows 0:60.0 for 59.96 s (should be 1:00.0).
- Dialogs keep the Tab key inside and give the focus back when they close.
- Save the PDF reader for offline use too (marked `later:` in sw.js).
- Gaps from `docs/STATUS.md`: faster start, text sizes in rem, the app's own dialog instead of `prompt()`, content security policy, "What's new" line.

## Done
- 3.0.11: changing songs asks about open edits and closes the editor (your wish, 17/12/2026).
- Edits stay in their own song: checked on the phone (17/12/2026).
- 3.0.10: the editors are in their own files, with a test; edits can no longer end up in the wrong song.
- Microphone on Android checked by hand (17/12/2026).
- 3.0.9: sound and microphone are in their own files, with a test; two microphone bugs fixed.
- Checked by hand (17/12/2026): a real share file, "your own edits" and a real update on a member's phone.
- 3.0.8: sharing is in its own files, with a test; three ways to lose edits or miss a message fixed; both cleanups done.
- 3.0.7: suggesting is in its own files, with a test; edits survive a failed send; a review is protected in all known places.
- Piano on the phone checked by hand (17/12/2026).
- 3.0.6: reviewing is in its own files, with a test; opening another song during a review no longer mixes up songs.
- 3.0.5: the full-screen piano is in its own files, with a test; three piano bugs fixed.
- 3.0.4: inbox, sharing and comparing are modules; a lost-suggestion bug fixed; eight unused functions removed.
- 3.0.3: song library and speed change are modules; `wsolaTrack` removed.
- 3.0.2: first modules; update check and empty backup fixed.
- 3.0.1: Back closes the editor first.
- 3.0.0: bigger buttons, own dialogs, shortcut list, new version numbers.
- 2026-12-17 a: offline start, error banner, README.
