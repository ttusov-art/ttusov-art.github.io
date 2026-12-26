# TODO: Part Coach

What does not fit the phone standard yet is in `docs/STATUS.md`.

## Next
- **Tabs (Songs is the first one since 3.2.49):** plan for the other three in `docs/PLAN-tabs.md` (20/12/2026). Step 1 (groundwork) is done and live as 3.2.0. Next: step 2 (moving things in; the Editor's tool choice is done, in the play row since 3.14.0: Jump to by the time, the tidied bookmark menu, graph layers per tab, empty-state lines), then step 3 (README screenshots, a one-time note, first-visit check) as a 3.2.x release. Do it before more splitting of `index.html`.
- Move the other modules that still use `localStorage` themselves onto `js/prefs.js` when touching them (about 20 files;
  `grep -rln localStorage js`), so every failed save is said.
- Split `index.html` further, with tests first. Out so far: `js/lib/`, `js/storage.js`, `js/inbox.js`, `js/share.js`,
  `js/state.js`, the full-screen piano (`js/ui/piano*.js`, `css/piano.css`), reviewing (`js/ui/review.js` and its neighbours), suggesting (`js/ui/suggest.js`, `approver-request.js`),
  sharing (`js/ui/share-file.js`, `share-links.js`, `updates.js`, `js/choices.js`), sound and microphone (`js/sound.js`, `js/mic.js`),
  the note and lyric editors (`js/ui/edits.js`, `note-editor.js`, `line-tools.js`, `lyric-editor.js`, `repeats.js`),
  the beat grid and the key (`js/beat.js`, `js/ui/beat-editor.js`, `js/lib/key.js`, `js/ui/key-view.js`),
  drawing (`js/ui/graph*.js`, `overview.js`, `colors.js`, `js/target.js`, `js/time.js`),
  touching the graph (`js/ui/graph-touch.js`, `key-column.js`, `flick.js`),
  playing (`js/ui/player.js`, `speed.js`, `loop.js`, `playlist.js`, `metronome.js`, `guide-tone.js`, `media.js`),
  the lyrics sheet (`js/ui/sheet*.js`, `js/lib/lyric-sheet.js`, `pdf-table.js`, `css/sheet.css`),
  recording and the delays (`js/ui/takes.js`, `take-insights.js`, `delays.js`, `calibration.js`, `live-voice.js`, `js/lib/claps.js`, `wav.js`),
  the check-up (`js/ui/checkup.js`, `checkup-report.js`, `run-numbers.js`, `js/judge.js`, `js/timing.js`, `js/lib/onsets.js`),
  bookmarks and practice lists (`js/bookmarks.js`, `js/ui/bookmarks.js`, `jump-menu.js`, `practice-lists.js`, `practice.js`),
  the warm-up (`js/lib/warmup.js`, `js/ui/warmup.js`), the song library and parts (`js/ui/library.js`),
  opening a song and its backings (`js/ui/open-song.js`), the set-up steps and the new-song wizard (`js/ui/setup-guide.js`, `wizard.js`),
  separating a song (`js/ui/separate.js`, `js/encode.js`), loading a song from files (`js/ui/load-files.js`).
  The planned steps are done (3.1.10); the pitch line and voice ranges (3.1.13) and the admin panel and usage count (3.1.15)
  followed. Left in the page's script (about 630 lines): `songReady` and the view, backup and restore, install notes, the boot
  screen and the buttons' wiring. Next candidate for one session: install, storage and updates (`js/ui/app-life.js`).

## To check by hand
- Flick the graph and catch it with a tap, once paused and once while the song plays: it stops there, and stays paused or plays on (since 3.16.3).
- Settings, Save my things on your phone: the file is in the downloads and the text under the button says so (since 3.16.2).
- Phone upright, and laptop with the mouse: Notes, pause on a wrong note, tap or click the right key; try two or three keys. In a song with repeats: the question lies on the graph, away from the note, and the keys stay where they are (since 3.15.0).
- Phone, sideways, Editor on a real song: Notes, pause on a wrong note, tap the right key: does the whole note change, also in a line that was never smoothed? Try two or three keys, then Undo once (since 3.14.0).
- Phone, upright and sideways: Notes and Lyrics in the play row: the pictures clear, Done and Stop easy to find (since 3.14.0).
- Phone, sideways: Time lyrics on a few lines: Place here in reach, dragging a label up and down (since 3.13.0).
- Phone, moderator, sideways: review one suggestion: Accept and Decline easy to hit, the violet notes clear (since 3.13.0).
- Phone: Practise → ⋯ → Intervals, upright and sideways: Guess and Sing a few; the microphone hears you in Sing; Back returns to Practise (since 3.12.7).
- Phone, sideways: a song with a small range (tap Auto if it shows): the keys look right and the notes are still easy to follow (since 3.12.5).
- Phone, sideways, singing in Practise: is your dot on the keys easy to follow (since 3.12.6)?
- Laptop, moderator: a real new song through the whole wizard, with its lyrics PDF chosen on the first page: right part and column, does each step say enough, is the order right? Close in the middle and use Continue set-up (since 3.8.0).
- Phone, moderator: open the wizard for one song (Editor → Set-up wizard): the graph on top, Back / Skip / Next easy to reach (since 3.8.0).
- Phone: a warm-up's examples (Listen first) are loud enough next to the chord, and you know when it is your turn (since 3.7.0).
- Phone: Editor → Edit target line on a real song: the graph fills the screen; hold to select, then all the buttons are easy to read and hit, in dark and light; notes behind the bottom buttons can still be reached (the arrows on the keys); Done editing brings everything back; the same during a review of a suggestion (since 3.6.0).
- Phone, singing: a siren and a slide in the Passaggio warm-up sound and look like one smooth line (since 3.5.2).
- Phone: lyrics sheet: Show all shapes, A−, A+ and Close fit in one row and are easy to tap (since 3.5.1).
- Phone, singing: Practise → ⋯ → Warm-up → each of the four as Baritone: do the notes fit (low G2, break B3–E4, top G4), is the pace right, is 2 s after the chord enough? The waiting circle shows at once (since 3.5.0).
- Phone and laptop, moderator: the shield at the top right in dark and light, easy to tell from Settings; lock and unlock once (since 3.4.0).
- Phone, as a member (a private window without the review key): after a share file with fewer songs, Update asks Remove old songs?; the list is easy to read and tap in dark and light (since 3.3.0).
- Moderator, laptop: Restore from a file with a real season zip: Select none, tick one song, Restore 1 song (since 3.3.0).
- Phone: lyrics sheet: tap lines while the song plays and while paused, scroll without jumping by accident, hold still loops (since 3.2.56).
- Phone, moderator: Editor on a real song: open Pitch line and Beat grid, change the tempo and the sensitivity, time a few lyric lines (since 3.2.55).
- Phone, moderator: Admin (the shield): every tool easy to read and tap in dark and light (since 3.2.52).
- Phone, moderator: Songs: change the part, ⋯ on a song with a suggestion, switch a kept backing (since 3.2.51).
- Phone: Bookmarks in the lyrics sheet: the menu fits, opening a bookmark keeps the sheet open at the right line (since 3.2.50).
- Phone: the Songs tab: in reach, the number readable, the last song in a long list not hidden behind the tabs; scrolling the list does not scroll the page behind; searching or typing a link there with the keyboard open (since 3.2.49).
- Phone: Practise bookmarks in dark mode with your real lists: easy to read and tap, no row wraps, also with large phone text (since 3.2.48).
- Phone, with your real voice: Practise bookmarks with a few repeats: one entry in Your recordings; do first → last and the words match what you heard? Listen plays the last repeat. The same with a loop (since 3.2.47).
- Phone: Bookmarks → Play several in a row…: tap three, Play: they go round until Stop, also with the screen locked (since 3.2.46).
- Phone: zoom the graph, open a few bookmarks (also from another song) and play through some: the zoom stays as you set it (since 3.2.45).
- Phone: hold and slide on the keys left of the graph: the large note name is clear of your finger, also at the top and bottom, with either hand, in dark and light (since 3.2.44).
- Phone: open a take, Play: Voice, Backing and You each open their pop-up; turning off and the sliders change the sound at once (since 3.2.42).
- Phone: mic off, tap Practise: the question; Stay in Listen; again, Turn on microphone: the phone's permission (first time), then Practise listening; close and reopen the app with the mic off while in Practise: it opens in Listen (since 3.2.41).
- Phone: open a volume pop-up, the speed slider or Bookmarks, tap the empty graph: it closes, the song does not start or stop (also while it plays); the next tap plays or pauses (since 3.2.40).
- Phone: the mic and the speed at the lower right above the sound switches, Bookmarks last in the play row (its count as a badge, the menu opens upwards, a tap on the graph closes it), in Listen and Practise (the Editor has Notes and Lyrics there since 3.14.0), dark and light; reachable with one thumb? (since 3.2.39).
- Phone: Settings → Feedback shows Gentle on a phone that never chose a level (a private window, or after Remove all Part Coach data); a phone that chose Normal keeps it (since 3.2.38).
- Phone: tap Voice, Backing, Tone and Click on the graph: the pop-up opens above them, the slider changes the volume while the song plays, Turn off / Turn on works, a tap on the graph or Back closes it; Settings has no Volume section; your old volumes are kept (since 3.2.37).
- Phone: open a take: only Play, Start over, You, Voice, Backing and Close take; holding the graph sets no loop; Start over goes to the take's start; after Close everything is back (since 3.2.34).
- Phone: Practise: the red dot on Play, the square while recording, a take after each run; Listen records nothing; mic off: no dot and the hint (since 3.2.33).
- Phone: with a take open, change Delay compensation in Settings (or Measure delay): the take's line, score and insights move with it (since 3.2.32).
- Phone: sing a run in Practise, tap the take: the Pitch and Timing lines read clearly and match what you heard; By section with Listen on a longer take (since 3.2.35);  a check-up still shows its report (since 3.2.31).
- Phone: sing two takes in Practise (one of a loop), tap one: its line on the graph, the view inside it; Play with Voice and Backing on and off; drag and flick stop at its ends; Close take; then sing again (since 3.2.29); the grey outside the take on the graph and the song map, in dark and light (since 3.2.30).
- Phone: Editor tab in dark and light: no framed buttons left (Edit target line, the note groups, Time lyrics with Back/Skip/Undo, the Lyrics editor; moderator: the pitch line and beat grid tools); the teal ones still stand out; the note groups are easy to hit (since 3.2.27).
- Phone: the graph fills the room down to the play row in all tabs; Practise: ⋯ → Key; sing, stop: your line appears; a check-up of your loop, a bookmark and a few lyric lines (since 3.2.26).
- Phone: Practise: the graph as high as in Listen; ⋯ in the play row (tap ⋯, then Warm-up; again, then Check-up); the sound switches on the graph; the smaller buttons on the graph hide fewer high notes and are still easy to hit (since 3.2.25).
- Phone: Your recordings without frames, in dark and light (since 3.2.24).
- Phone: zoom the graph out on a fast song: the beat lines thin out to bars; the Bookmarks menu in Listen has no Practise entries (since 3.2.22).
- Phone: lyrics sheet from a PDF: tap a header to hide a column, tap the thin strip to show it; the sideways section names (since 3.2.21).
- Phone: tap the lyrics in Listen and Practise: the sheet opens; the corner button; the sheet's new buttons; Print lyrics sheet from the Lyrics editor on a laptop (since 3.2.20).
- Phone: with your Picture delay set, the note above the graph changes as the playhead reaches the next note (since 3.2.18).
- Phone: the readout box and mic on the graph in all three tabs (nothing covers the line you need),  the rounded buttons, in dark and light (since 3.2.17).
- Phone: Songs → Add songs → From a shared link… and From this device…; after adding by link the first song pulses (since 3.2.16, changed in 3.2.51).
- Phone: the tabs at the bottom (nothing hidden under the bar, the lock-screen gesture line clear of it, the mic stays as it was when you switch), switching between Listen, Practise and Editor with the microphone on, and the tab is remembered after closing the app (since 3.2.0).
- Phone: Back closes Songs and Settings (first press), only then asks about leaving; opening a song from Songs shows the song (since 3.2.0).
- Phone: a song with long lyric lines: each part on one line, and the next part comes in time with its notes; the header in one row (since 3.2.3).
- Phone: Editor tab, make one edit, tap Listen: it asks about the edit; during a review the tab stays in Editor (since 3.2.0).
- Laptop: open the lyrics sheet and import a PDF once (the PDF reader still goes the old way, outside the sets) (since 3.1.13).
- Phone: right after an upload, open the app within a few minutes: it should start straight away, with no second load (since 3.1.13; 3.1.13 itself checked 20/12/2026).
- Phone or laptop: load a vocals file and a backing file, then Add to library (since 3.1.10).
- Laptop, moderator: separate one short song with Keep in library on, then Cancel one (since 3.1.9; the model is now kept by `js/storage.js`).
- Moderator device: rename a part and check that its share link is still there (since 3.1.6).
- iPhone: zoom and flick on the graph while a song plays, and drag up and down on the graph: the page must scroll calmly (since 3.0.15).
- iPhone: open once online, then flight mode, close and open again (Android: works, 17/12/2026).
- Moderator device: Check inbox once (since 3.0.4).
- Phone: a check-up report's ▶ Listen plays your voice like the choir (since 3.1.1; the take buttons went in 3.2.29).
- Phone with headphones: Measure delay once, and close it once with Back (since 3.1.1).
- Moderator, laptop: import one real lyrics PDF and print the sheet (since 3.0.20).
- Moderator device: review one real suggestion, and during it try to open another song: it should say to finish first (since 3.0.6).
- Phone: one check-up of a single section, then Listen and Save as practice list (since 3.1.2).
- Phone: Practise bookmarks over two songs, once slower, with a few quick taps on Next (since 3.1.3).

## Ideas
- Page scrolling after an up or down flick on the graph measures the finger with `performance.now()` (`pageDrag()` in `js/ui/flick.js`), so on a busy phone the page may stop at once instead of scrolling on. The song's flick uses the events' own times since 3.1.14 (`mobile.md` §2); do the same here.
- Lint: old findings are recorded (`python3 ../app-standards/tests/lint.py --list`): about 104 hidden errors, 81 places that use `localStorage` themselves, 3 `prompt()` boxes. `js/storage.js` (3.16.1) and `index.html` (3.16.2) are done.
- `tests/check_code.py` can go once the shared linter has run on GitHub for a while: it finds the same (also in `tests/all.py` and CLAUDE.md).
- Wizard on a phone: the help says *Tap Time lyrics* and *Edit target line*, the buttons say Lyrics and Notes there (3.14.0). Name the button as it looks on that screen?
- Laptop with a very sharp screen (2×) and a large window: a frame of the graph takes about 4 ms instead of under 1 ms, in Listen since long and in the Editor since 3.14.0, because Chrome keeps only about 32 MB of saved pieces waiting. Pieces of half a screen in `js/ui/graph-tiles.js` would stay below that. Phones are far below it (measured 23/12/2026).
- Falling notes: the sound switches could fade while the song plays, if they cover the high notes (3.11.2).
- Keys (`/keys/`) still follows the device; it could read the same setting (`pc-theme`, same address) (3.12.0).
- Falling notes (3.10.0): your sung line is under the keys after you stop (pull the notes up to see it); a small strip of the past could show between the notes and the keys, if it is missed.
- Falling notes: as a choice on the laptop and tablet (left out for now). Your recordings sideways, without turning the phone.
- Editor sideways (3.13.0): Pitch line, Beat grid and Lyrics editor in a panel beside the graph, if turning the phone for them is a nuisance (left out, your choice 23/12/2026).
- Sideways, everyday messages do not show in any tab (3.11.2), so a member who sends *Sounds off* there does not see the thank-you. A short note over the piano?
- Sideways in a review on a phone lower than 350 px, ↶ and ↷ for notes changed by hand are missing (3.13.0; the review's own Undo is there).
- Wizard: several songs at once, separated one after the other (3.8.0, left out for now).
- Warm-ups: if 5 minutes is too long with an example before every chord (3.7.1), take out a few repeats per exercise, or a switch: before every chord / once per exercise.
- Time lyrics on a phone could float its buttons (Back, Skip, Undo, Place here) on the graph too, as Edit target line does since 3.6.0.
- Warm-ups: a "Record this one" choice, to hear your passaggio from outside now and then, if it is missed (3.5.3).
- Note starts in a warm-up: `findOnsets` (`js/lib/onsets.js`) finds about 14 inside one siren and 6 inside a slide. Since 3.5.3 warm-ups are not recorded, so it only matters for a check-up of one. Leave slides out there, without changing it for songs.
- `interactive-widget=resizes-content` in the viewport tag (`mobile.md` §1): the graph takes the room that is left, so it may shrink when the keyboard opens. Try it on a real phone, then take it out of `known` in `tests/phone.config.json`.
- Warm-ups (3.5.0): for altos and mezzos also the lower break (chest to mix, about E4–G4); today Passaggio is the upper one.
- A small dot on the Admin shield when something waits there (changes to share, approver requests).
- Songs or Admin: delete several songs at once (a new season means deleting every old song one by one, in each part).
- The number on Songs counts the songs on the phone, so it goes up only after Update. Show waiting songs too, like "9 +2", so members see that new ones are out? (asked 22/12/2026, no answer yet)
- A repeat that you pause in the middle counts in the session's %, but not as a repeat (its two halves are not joined) (3.2.47).
- A tap on the song map (under the graph) that closes a pop-up still jumps there; the graph itself no longer reacts to such a tap (3.2.40). Same rule for both?
- The check-up report's Listen plays your voice at a fixed volume; it could follow **You** (3.2.42).
- `pc-voltake` and `pc-take-muted` (3.2.42) are saved with `localStorage` directly, like the other volumes; move all of them onto `js/prefs.js` together.
- An open take's sections: *Save as practice list*, as in the check-up report (left out to keep it lean).
- Cleanup (later): since 3.2.29 the app no longer uses `js/lib/wav.js` (only the tests make backings with it); it could leave `APP_FILES` and move under `tests/`.
- Delete `js/ui/last-run.js` (and its line in `RETIRED` in `tests/test_offline.py`) once every phone runs 3.2.36 or newer (renamed to `run-numbers.js`; older service workers still name it in their file list).
- Delete `fonts/atkinson*` and `fonts/OFL-Atkinson-Hyperlegible.txt` once every phone runs 3.2.23 or newer (nothing reports versions yet; a few weeks after the last member opened an older one is a fair guess); older service workers still list them (3.2.23). `tests/test_file_sets.py` plays a 3.1.12 phone and needs them too.
- Bookmarks of other songs left the Songs menu in 3.2.16: if they are missed, show a song's bookmarks under its row in the song list.
- The calm look for the rest: the review bar for suggestions. Done: Practise (3.2.24), Practise bookmarks (3.2.48), Songs (3.2.51), Settings (3.2.52), Editor (3.2.55), all windows (3.9.0).
- The ▲ ▼ arrows on the keyboard column (38 × 26) are outside the size scale of 3.2.8; they sit on the keys on purpose. Check whether they should follow it.
- The `pc-open-lib`, `pc-open-song`, `pc-open-set`, `pc-open-lead` keys are no longer used since 3.2.0, `pc-sheetcompact` and the `font` inside `pc-sheettype` since 3.2.20/3.2.21, `pc-rec-on` since 3.2.33 (REC went); remove them from phones once, later. Also `pc-trail` since 3.2.26.
- Click: the 2·4 and beat-1-only choices were taken out in 3.1.16 ("simple toggle for now"). If they come back, the code is in `js/ui/metronome.js` before 3.1.16; maybe as a setting rather than more taps on the button.
- Scrolling the page by dragging the graph (`startPageFling` in `js/ui/flick.js`) still measures with `performance.now()`; give it the events' own times too, like the flick on the graph (3.1.14).
- One set of files per version (3.1.13) could go into `mobile.md` §7 for every phone app, once it has worked on the phones for a while.
- `setPartRange` (`js/ui/library.js`) still saves with `localStorage` itself; move it onto `js/prefs.js`.
- Loading a vocals file keeps the backing that was there, also the warm-up's ("Warm-up chords", 3½ minutes) under a short new song.
  Clear it when the old backing belonged to another song? Found while moving the code (3.1.10, `tests/test_load_files.py` shows it).
- Practice lists: "Delete list" deletes at once; a toast with Undo would be safer.
- Lyrics sheet from typed lyrics: section names (a line like `[Chorus]`) as coloured sections and in the Jump menu.
- Cleanup: `js/ui/lyric-editor.js` (about 600 lines) does two things, the lyric lines and Tap to time; split it.
- Practising with ←: just after a tempo change to a slower tempo, one press can jump over two beats (it steps by the beat length at the playhead, not the one before it).
- Lyrics: rewording a line and adding one next to it in the same go can give the old time to the new line (`alignLines` in `js/lib/diff.js` pairs them by place, not by how similar they are).
- The functions modules still borrow from index.html are listed in `app` (`js/state.js`, marked `later:`): 14 since 3.1.15, all defined in `index.html`; the list gets shorter with every part that moves out.
- Piano on an upright phone: the Intervals button is off the right edge (the bottom row scrolls sideways); wrap it onto a second row.
- `js/storage.js` opens the database anew for every read and write; one shared connection would be lighter.
- Dialogs keep the Tab key inside and give the focus back when they close.
- Save the PDF reader for offline use too (marked `later:` in sw.js).
- Parts: the two `prompt()` boxes (new part, rename part) are now in `js/ui/library.js`; replace them with the app's own dialog.
- Gaps from `docs/STATUS.md`: faster start, text sizes in rem, the app's own dialog instead of `prompt()`, content security policy, "What's new" line.

## Done
- 3.16.3: a tap that catches a flick only stops it (your wish).
- 3.16.2: moving to another phone and full storage say what was not sent, saved or loaded; the 69 hidden errors in `index.html` are handled or explained (your OK).
- 3.16.1: old songs keep their audio when they get a part; a library that cannot be read stops sharing and backup instead of looking empty; the hidden errors in `js/storage.js` are handled or explained (your OK).
- 3.16.0: a full screen button under mute on a phone held sideways (your wish); checked on the phone 24/12/2026. The short hint when it starts is Chrome's own, a page cannot turn it off; always opening in full screen (manifest) was considered and not chosen.
- 3.15.1: a recording that played to its end goes back to its start (your wish); checked on the phone 24/12/2026.
- 3.15.0: a key changes the note on the orange line upright and on the laptop too; cleanup of three hidden buttons (your OK).
- 3.14.0: the Editor's tools in the play row, the graph as high as in Listen; sideways a key changes the note on the orange line, which is on the keys again (your wishes).
- 3.13.1: Editor sideways: the Line buttons in Cut's column (your wish).
- 3.13.0: the Editor sideways, with falling notes (your wish).
- 3.12.7: Practise → ⋯ → Intervals (your wish).
- 3.12.6: sideways: your voice's dot is on the keys (your wish).
- 3.12.5: sideways: keys of a normal width, also in songs with a small range (your wish).
- 3.12.4: sideways: the play buttons in the upright order (your wish).
- 3.12.3: sideways: Songs is the lowest tab (your wish).
- 3.12.2: cleanup: the windows' styles are in one file.
- Checked on the phone by Tõnis (22/12/2026): the windows (3.9.0), the falling notes and the lyrics sheet sideways (3.11.4), dark or light (3.12.1).
- 3.12.1: Settings starts with Delay and Sound again.
- 3.12.0: a setting for dark or light (your wish).
- 3.11.4: smaller, quieter buttons in the lyrics sheet (your wish).
- 3.11.3: sideways: Settings, mute and the turned title at the left edge, more room for the lyrics (your wish).
- 3.11.2: sideways: the graph's buttons at the lower right, the tabs beside the play buttons, nothing on the left (your wishes).
- 3.11.1: sideways: the graph's buttons on the graph again, a slim column of smaller play buttons (your wishes).
- 3.11.0: the lyrics sheet sideways has its buttons left and right in columns (your wish).
- 3.10.2: sideways: shorter keys, the song map on the right, Previous, Next and Start over right above Play (your wishes).
- 3.10.1: the sideways piano in the look of the upright keys (your wish).
- 3.10.0: a phone held sideways shows falling notes over a piano (your idea).
- 3.9.0: all windows in the look of the main tabs; no Pedal in the key window (your wishes).
- 3.8.0: a full-screen wizard for new songs, from choosing the file to sharing (your wish).
- 3.6.0: Edit target line on a phone: the graph fills the screen, the note tools float on it (your wish).
- 3.7.2: Help in Settings checked against the app and updated.
- 3.7.1: warm-ups: the example before every chord (your wish).
- 3.7.0: warm-ups: hear each line before you sing it (your idea).
- 3.5.3: warm-ups are not recorded (your wish).
- 3.5.2: the play row's buttons stay in place between Listen and Practise; warm-up slides without gaps (your wishes).
- 3.5.1: The shared phone checks run for Part Coach; the hidden live scores, unused styles and needless exports are out.
- 3.5.0: four fixed warm-ups for your voice type, a waiting circle, and made 4× faster (your wishes).
- 3.4.0: Admin has its own button and screen, shown only with admin rights (your wish).
- 3.3.0: members are asked to remove songs you no longer share; Restore lets you choose songs (your wishes).
- 3.2.58: the share window says Songs tab.
- 3.2.57: the graph in the Editor is a little higher.
- 3.2.56: a tap on a line in the lyrics sheet goes there; shapes only with the button (your wish).
- 3.2.55: a calmer Editor, the moderator's tools in folds (your wish).
- 3.2.54: the Bookmarks menu in the lyrics sheet stays inside the screen on a phone.
- 3.2.53: Play in the lyrics sheet mirrors the main one, with the red dot in Practise (your wish).
- 3.2.52: calmer Settings with all texts gone through (your wish).
- 3.2.51: a cleaner Songs tab, one line per song (your wish).
- 3.2.50: Practise this song opens the window first; the same Bookmarks button in the lyrics sheet (your wishes).
- 3.2.49: Songs is the first tab at the bottom (your wish).
- 3.2.48: a calmer Practise bookmarks window (your wish).
- 3.2.47: one entry with a summary for a whole practice session (your wish).
- 3.2.46: play several bookmarks in a row from the Bookmarks menu, round and round (your wish).
- 3.2.45: opening a bookmark keeps your zoom (your wish).
- 3.2.44: the pressed key's note shows large beside the finger (your wish).
- 3.2.43: cleanup of the Bookmarks button's styles.
- 3.2.42: an open take's Voice and Backing work again; You sets your recorded voice (your wish).
- 3.2.41: Practise asks to turn on the microphone when it is off (your wish).
- 3.2.40: a tap on the graph that closes a pop-up or menu does not play or pause (your wish).
- 3.2.39: mic and speed at the graph's lower right, Bookmarks in the play row (your idea).
- 3.2.38: Feedback starts at Gentle (your wish).
- 3.2.37: the volume sliders moved from Settings into a pop-up on the sound switches of the graph (your idea).
- 3.2.35: one clear summary under an open take (Pitch and Timing lines, sections only when several); no Loop it.
- 3.2.34: an open take shows only its own controls; Start over goes to the take's start.
- 3.2.33: Practise: Play records (red dot), REC gone; only Practise records.
- 3.2.32: takes follow Delay compensation; no Voice timing slider.
- 3.2.31: Last run gone; an open take shows how it went.
- 3.2.30: the song outside an open take is greyed out.
- 3.2.29: a take opens on the graph for analysis (its line, the view inside it, Play with Voice and Backing); no Save.
- 3.2.28: the graph's buttons are the same in all three tabs; no Key button on the graph.
- 3.2.27: Editor buttons in the Listen look.
- 3.2.26: the graph grows on tall phones; speed under the mic, Key in the ⋯ menu; no pitch-line button (line shows when stopped); check-up of a loop, bookmark or lyric lines.
- 3.2.25: Practise: REC and ⋯ (Warm-up, Check-up) in the play row, no panel under the graph, no live scores; sound switches in Practise; smaller, more see-through buttons on the graph.
- 3.2.24: Practise buttons in the Listen look (no frames, soft fill, rounded corners).
- 3.2.23: cleanup: the unused Atkinson Hyperlegible font is no longer saved or credited (files kept, see Ideas).
- 3.2.22: no Practise entries in Listen's Bookmarks menu; beat lines thin out to bars when zoomed out.
- 3.2.21: lyrics sheet: headers hide and show columns (no part buttons, no fold button); section names sideways.
- 3.2.20: the lyrics sheet as a light view: open by tapping the lyrics, no font list, Print or phrase buttons, Listen-style buttons, full width; Print in the Lyrics editor.
- 3.2.19: Settings starts with the delays and the volumes; Help above Admin.
- 3.2.18: the target note changes with the graph's playhead (it waited for the Voice delay too); no Save button under Kept backings.
- 3.2.17: the readout on the graph (note and your pitch), mic under the corner buttons, no key in Listen, scores in the Practise panel; rounded rectangles instead of circles.
- 3.2.16: Songs screen: the second card adds songs (Add songs menu), no Lyrics sheet button; songs open from the list.
- 3.2.15: cleanup: the lighter-button rules folded into the originals; `docs/STYLE.md`.
- 3.2.14: no lyric labels at the bottom of the graph (still at the top while editing or timing); no empty row under the status line; see-through switches when on.
- 3.2.13: the sound switches as pictures on the graph; the time beside the status line.
- 3.2.12: lighter sound switches (pills) and note arrows.
- 3.2.11: lighter readout row (round mic) and tabs (a soft pill on the current one).
- 3.2.10: lighter buttons: a round play row without frames, no frames in the header and on the graph.
- 3.2.9: a tap near the song map's lower edge jumps there (it opened the status line).
- 3.2.8: four equal readout cells with the mic last; one size scale (48 main rows, 40 other buttons).
- 3.2.7: the song count clear of the lines; note, key and mic cells are the buttons themselves.
- 3.2.6: header buttons in one group; note and key as high as the mic; no speed or pitch-line button in Listen.
- 3.2.5: readout and graph in one card without titles; the time in the sound row; Help in Settings; see-through bar.
- 3.2.4: less empty space; a more compact bar at the bottom.
- 3.2.3: long lyric lines come in parts on one line; Part Coach, version and song share one row with the buttons.
- 3.2.2: Play sits just above the tabs, the graph fits the screen, the status line shows one line (tap for all).
- 3.2.1: the tab bar no longer disappears when you tap the mic on a phone.
- 3.2.0: Listen, Practise and Editor tabs at the bottom; Songs and Settings open from the top bar (step 1 of the tabs plan).
- 3.1.16: the Click button is a simple on/off switch, every beat with beat 1 accented (your wish).
- 3.1.15: the admin panel, member tips and usage count are in their own files, with a test.
- 3.1.14: a flick's speed is measured with the touches' own times; the flick test no longer depends on a calm test machine.
- Checked on the phone (20/12/2026): 3.1.13 starts online and offline with the right version.
- 3.1.13: one set of files per version, so a start never mixes versions; the pitch line and voice ranges are in their own file, with a test.
- 3.1.12: a start with old and new files mixed loads once more by itself.
- 3.1.11: `app` holds only what is still in `index.html`; modules import the rest directly.
- 3.1.10: loading a song from files is in its own file, with a test; the planned split of `index.html` is done.
- 3.1.9: separating a song is in its own files, with its first test; nothing changes on the screen.
- 3.1.8: the set-up guide is in its own file, with a test; nothing changes on the screen.
- 3.1.7: opening a song and its backings are in their own file, with a test; times like 0:60.0 fixed.
- 3.1.6: the song library and parts are in their own file, with a test; every screen shows the same as before.
- 3.1.5: the warm-up is in its own files, with a test; it sounds exactly as before.
- 3.1.4: one `js/prefs.js` for small device storage, which says when a save fails; shared test helpers in `tests/helpers.py`.
- 3.1.3: bookmarks and practice lists are in their own files, with a test; nine bugs fixed.
- 3.1.2: the check-up and the on-time score are in their own files, with a test; eight bugs fixed.
- 3.1.1: recording and the delays are in their own files, with a test; twelve bugs fixed.
- Checked on the phone (17/12/2026): the lyrics sheet with typed lyrics (3.1.0).
- 3.1.0: the lyrics sheet for lyrics typed by hand (your wish); melody shapes stay in their column; the PDF reader is split into steps.
- Checked on the phone (17/12/2026): 3.0.20 works.
- 3.0.20: the lyrics sheet is in its own files, with a test; nine bugs fixed.
- Checked by hand (17/12/2026): opening a part link such as `?tenor`.
- 3.0.17 to 3.0.19: the lock screen shows "Paused" and an orange picture while paused (your wish); checked on the phone (17/12/2026).
- Checked on the phone (17/12/2026): lock screen buttons, headset button and changing the speed (3.0.16).
- 3.0.16: playing is in its own files, with a test; six bugs fixed.
- Checked on the phone (17/12/2026): 3.0.15 works as intended.
- 3.0.15: touching the graph is in its own files, with a test; four bugs fixed. Changes to one song at the same moment no longer overwrite each other.
- Checked on the phone (17/12/2026): 3.0.13 and 3.0.14 work nicely.
- 3.0.14: the pitch graph and the song map are in their own files, with a test; three drawing bugs fixed.
- 3.0.13: the beat grid and the key are in their own files, with a test; six bugs fixed, tempo and key changes count as not published.
- 3.0.12: the old Analyse code and unused names removed.
- 3.0.11: changing songs asks about open edits and closes the editor (your wish); checked on the phone (17/12/2026).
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
