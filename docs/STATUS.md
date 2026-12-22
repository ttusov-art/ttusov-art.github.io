# Part Coach against the phone standard (`mobile.md`)

Checked 17/12/2026 (version 3.1.3). Since 3.5.1 the shared `phone_checks.py` runs here too
(`tests/phone.config.json`, made-up songs in `tests/phone-songs.js`; part of `tests/all.py`). Its agreed gaps are under `known` in
that file: the viewport tag, the content security policy (three checks) and the start speed. Left out of the tap sizes: the lines of
the lyrics sheet (about 32 px, so that a song fits; A+ makes them bigger) and the message line under the graph (20 px).
This was not a check of every single rule.

| § | Rule | Status |
|---|---|---|
| 0 | Modules, small files | Partly: storage, inbox, calculations, the full-screen piano, reviewing, suggesting, sharing, sound, microphone, the editors, the beat grid, the key, the drawing, touching the graph, playing, the lyrics sheet, recording, the delays, the check-up, bookmarks and practice lists, the warm-up, the song library and parts, opening a song, the set-up steps and the new-song wizard, separating, loading from files are out; the planned split is done (3.1.10), the voice ranges (3.1.13) and the admin panel (3.1.15) followed, and the page's script has about 615 lines |
| 1 | No sideways scrolling, safe areas | Yes, except `interactive-widget=resizes-content` in the viewport tag |
| 2 | Tap areas of at least 44 px | Yes, except the lines of the lyrics sheet and the message line under the graph |
| 4 | No `confirm()`, error banner | Yes; two `prompt()` boxes are left (new part, rename part) |
| 5 | Back closes the top layer | Yes, but pages and sheets have no address of their own |
| 7 | Offline, install, update banner, backup | Yes; a "What's new" line is missing. Beyond the standard (3.1.13): one set of files per version, so a start never mixes versions (still network first, as §7 says) |
| 7 | Start within 1 s | No: about 3 s at first opening (measured on a computer, not a phone) |
| 9 | Text size 200 % | No: all sizes are in px |
| 9 | Accessibility check (axe) | No serious findings (in the tests since 3.5.1, on every screen in `tests/phone.config.json`) |
| 11 | Text at least 12 px | Yes on the main screens (3.5.1); a few labels in the piano, the key window and the lyrics sheet's melody shapes are still 10 or 11 px |
| 12 | Content security policy | No: needs the scripts moved out of `index.html` |
| 13 | `docs/STYLE.md` | Done (20/12/2026, after the tabs redesign) |
| 15 | Quick tests before publishing, all after | Done (22/12/2026), the shared phone checks too (since 3.5.1) |
