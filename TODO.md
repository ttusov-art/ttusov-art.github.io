# TODO: Part Coach

Gaps against the phone standard (`mobile.md` in app-standards), checked 17/12/2026.

## Next
- Split `index.html` into modules bit by bit, with tests first. Done: `js/lib/` pitch, beats, zip, format, version (3.0.2). Next: speed change (`wsola`, `pvTrack`) and the song library storage.

## To check by hand
- iPhone: open once online, then flight mode, close and open again (Android: works, 17/12/2026).
- Phone: does the new button size feel right, also in the editor and the piano?

## Ideas
- Cleanup: `wsolaTrack` in index.html is not used any more (about 35 lines); `fftIn` and `fftRadix2` do the same job.
- Part names are still asked with the browser's `prompt()` box (new part, rename part): use the app's dialog.
- `fmtT1` shows 0:60.0 for 59.96 s (should be 1:00.0).
- Faster start (about 3 s at first opening; the goal is 1 s).
- Text sizes in rem, so the browser's text size setting works.
- Content security policy (needs the inline scripts moved to files).
- Dialogs keep the Tab key inside and give the focus back when they close.
- Save the PDF reader for offline use too (marked `later:` in sw.js).

## Done
- 3.0.2: first modules; update check and empty backup fixed.
- 3.0.1: Back closes the editor first.
- 3.0.0: bigger buttons, own dialogs, shortcut list, new version numbers.
- 2026-12-17 a: offline start, error banner, README.
