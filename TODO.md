# TODO: Part Coach

Gaps against the phone standard (`mobile.md` in app-standards), checked 17/12/2026.

## Next
- Buttons at least 44 px high: 21 on the main screen are smaller (Play 40 px, note arrows 26 px).
- Replace the two browser `confirm()` boxes with the app's own dialog.
- `?` shows all keyboard shortcuts.
- Versions as MAJOR.MINOR.PATCH. Trap: installed apps compare versions as text, so the first new number must be 3.0.0 or higher, or phones still on a 2026-… version will not see the update banner.

## To check by hand
- Android and iPhone: open once online, then flight mode, close and open again.

## Ideas
- Faster start (about 3 s at first opening; the goal is 1 s).
- Text sizes in rem, so the browser's text size setting works.
- Content security policy (needs the inline scripts moved to files).
- Split `index.html` into modules bit by bit, with tests first.
- Save the PDF reader for offline use too (marked `later:` in sw.js).

## Done
- 2026-12-17 a: offline start, error banner, README.
