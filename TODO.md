# TODO: Part Coach

What does not fit the phone standard yet is in `docs/STATUS.md`.

## Next
- Split `index.html` further, with tests first. Out so far: `js/lib/`, `js/storage.js`, `js/inbox.js`, `js/share.js`.
  Next: the full-screen piano (then also merge its button sizes, marked `later:` in index.html), after that the review
  and sharing screens (`js/ui/`).

## To check by hand
- iPhone: open once online, then flight mode, close and open again (Android: works, 17/12/2026).
- Laptop: separate a song once (its model file is now kept by `js/storage.js`).
- Moderator device: Check inbox, make a share file, and review "your own edits" once (since 3.0.4).
- Phone: opening a part link such as `?tenor` says everything is up to date (since 3.0.4).

## Ideas
- Cleanup: the rest of the old Analyse feature (`ANA`, `anaRun`, `anaKey`, `anaHist`, `anaShow`, `#anaBox`): nothing opens it any more, but two texts still mention Analyse. `python3 tests/check_code.py` lists more unused names.
- `js/storage.js` opens the database anew for every read and write; one shared connection would be lighter.
- `fmtT1` shows 0:60.0 for 59.96 s (should be 1:00.0).
- Dialogs keep the Tab key inside and give the focus back when they close.
- Save the PDF reader for offline use too (marked `later:` in sw.js).
- Gaps from `docs/STATUS.md`: faster start, text sizes in rem, the app's own dialog instead of `prompt()`, content security policy, "What's new" line.

## Done
- 3.0.4: inbox, sharing and comparing are modules; a lost-suggestion bug fixed; eight unused functions removed.
- 3.0.3: song library and speed change are modules; `wsolaTrack` removed.
- 3.0.2: first modules; update check and empty backup fixed.
- 3.0.1: Back closes the editor first.
- 3.0.0: bigger buttons, own dialogs, shortcut list, new version numbers.
- 2026-12-17 a: offline start, error banner, README.
