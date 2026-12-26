# Part Coach: rules for this repo (level 3)

Follow `how-i-build` (level 1) and the phone standard `mobile.md` in `tusov-home/app-standards` (level 2), plus the
rules here. Part Coach is older than both: `docs/STATUS.md` lists what does not fit yet. What the app does and what
each file is for: `README.md`. Open work: `TODO.md`. Looks: `docs/STYLE.md`.

## Be careful, people use this
- About 50 choir members have it on their phones (Android and iPhone), with songs stored on the device.
  **Never rename a database store, a song field or a `pc-…` localStorage key without a migration.**
- The repo is public and publishes from `main` by itself. No keys, names or real songs in it; tests use made-up data.
- **The address must stay** `https://ttusov-art.github.io/`: links, home screen icons and stored songs depend on it
  (decided 17/12/2026: no rename, and never move the repo to another account, that would empty everyone's library).
- Never send anything to the real inbox or Dropbox from a test. `tests/test_sharing.py` has pretend ones.
- A change to `suggestions-inbox.gs` does nothing until Tõnis pastes it into Google by hand: say so clearly.

## Words
- **Moderator:** manages sharing and reviews suggestions. Never "choir leader", that is someone else.
- **Member**, **approver**, **part** (Tenor, Alto 1 …), **backing**, **share file**, **suggestion**.
- No game-style features (stars, points); exercises are welcome.

## How the code is split
- `index.html` still holds the page, the styles and most of the code, in one `<script type="module">`. It moves to
  modules step by step; new code goes into `js/` from the start.
- Only `js/storage.js` touches the song database. Only `js/inbox.js` talks to the inbox. `js/lib/` never touches the page.
- **Moving code:** first a test that describes today's behaviour and passes on the old code, then move without
  changing anything, then compare. Bugs found on the way get their own line in the CHANGELOG.
  How (since 3.1.5): `git worktree add /tmp/pc-old HEAD`, copy the new test there and run it with `PRINT=1` twice (tests
  serve their own folder, so the old copy runs while you edit); the printouts must be equal, then equal to the new code's.
  Examples: `tests/test_warmup.py`, `tests/test_library.py`. Afterwards `check_code.py` warns about imports `index.html` no longer needs.
- `S` is the shared state object, `$` is `document.querySelector`; both come from `js/state.js`.
- `js/ui/` has one file per screen. A module cannot import from `index.html`; what it still needs from there it
  calls through `app` (`app.setTarget()`), filled once at the top of the page's script. Only list real `function`s there:
  a `const` further down does not exist yet at that moment and the app does not start. `app` holds only what is still
  defined in `index.html` (14 since 3.1.15); a function that lives in a module is imported from that module.
- Edits are saved only through `js/ui/edits.js` (it copies the edit at once and writes it a moment later). Read a song
  from the database after an edit? `await flushEdits()` first.
- A saved song is changed only with `libUpdate(id, patch)` or `libChange(id, (song) => …)` (`js/storage.js`): they wait for each
  other and read a fresh copy. Never `libGet`, change, `libPutRaw`: that undoes what was saved in between (3.0.15).
  And never save an entry of `libMeta()` or `libListLight()`: it has no audio, so the song would lose it (3.16.1).
- `libListLight()` fails when the library cannot be read: use it for anything that decides, saves or shares. `libMeta()` is for showing: it
  gives an empty list then, and `libUnreadable()` is true.
- The beat grid is read through `js/beat.js` and changed only in `js/ui/beat-editor.js` (`beatEdited()` saves and repaints).
  Something the app found by itself (a key) is saved with `libUpdate(id, patch, { quiet: true })`: no edit, no update for members.
- Drawing: `draw()` in `js/ui/graph.js` paints the graph and the song map. The still parts are kept as saved pieces
  (`graph-tiles.js`): changed the target line? `S.stripTok++` and `S.ovwImg = null` (`targetEdited()` does it), or the old picture stays.
- Tabs (`js/ui/modes.js`): Listen, Practise and Editor are modes (`S.mode`, `data-tab`). **Songs is a tab to the eye only** (3.2.49):
  a screen above the tabs; `S.mode` stays the tab you came from, and an opened song shows there.
- One Bookmarks menu (`#secMenu`, `js/ui/jump-menu.js`) serves two buttons: it moves to the one you tap, in the play row or in the
  lyrics sheet (3.2.50). Styles of the look: `css/windows.css` (every window), `css/screens.css` (Songs, Settings), `css/editor.css`, `css/practice.css`.
- Touching the graph: `js/ui/graph-touch.js` decides in `onDown()` what a press is (its header lists them all); the keys on the
  left are in `key-column.js`. Use real touch events in tests (`Hand` in `tests/test_touch.py`). Speeds: `mobile.md` §2;
  here `Hand` gives each touch its time (`up(quick=True)` for a flick).
- **Falling notes** (3.10.0, a phone held sideways; the Editor since 3.13.0, not the wizard): `js/ui/fall-view.js` decides when (`lane.falls`, `body.fall`), `css/fall.css` has the
  layout. The graph is drawn and touched as ever, x = time, y = pitch; `js/ui/lane-box.js` turns the drawing (`turn()`, `words()` for text) and the fingers
  (`boxOf()`, `evOn()`). So in graph code: never `canvas.clientWidth`, `getBoundingClientRect()`, a fixed 0.3 or `LABELW` for the keys' room, but `boxOf(canvas)`,
  `headAt(w)`, `lane.label`; text on the graph through `words()`. The piano is `js/ui/fall-keys.js`.
  Arrows on the note tools turn in CSS (`.ed-ar`), so a new one needs that span.
  Tests: `tests/test_fall.py`, `tests/test_fall_editor.py` (every state at three sizes: whole, in reach, nothing on top of each other).
- Playing: `js/ui/player.js` has one frame loop, started only through `startTicking()`. Never call `requestAnimationFrame(tick)`
  yourself: two loops do everything twice (3.0.16). The screen lock is only in `media.js` (`screenOn()`, `screenOff()`).
- Lyrics sheet: `openSheet()` in `js/ui/sheet.js` draws the whole table again; never keep a cell (`td`) across it. Something that takes long
  (a PDF) remembers `S.guideBuf` first and is dropped when another song is open afterwards (3.0.20).
- The target line changed: call `newOnsets()` (`js/timing.js`), else the note starts are the old ones (`targetEdited()` does it).
- Check-up: `S.check` = the one that is running; whatever changes the song or starts something else calls `checkupEnd()`.
- Bookmarks and practice lists are read and saved only through `js/bookmarks.js`. `S.prac` = a playthrough that is running;
  opening songs one at a time is `goTo()`'s job (`js/ui/practice.js`): two `openLibSong()` at once end in the wrong song.
- Recordings (`js/ui/takes.js`) belong to one song: `ofThisSong(take)` before playing or scoring one. `S.review` = listening to one now.
  `S.study` = the take open on the graph (3.2.29): `inTake()` (`js/time.js`) keeps the playhead inside it, so anything that sets
  `S.pos` from a touch, a key or the song map goes through it; `play()` then hands over to `playTake()`. Whether a run records:
  `recordsNow()` (Practise but not a warm-up, or a check-up), used by `beginTake()` and the Play label (`setPlayLbl()`). Takes follow `S.delay`:
  `setDelay()` calls `followDelay()`. What a take says about your singing: `js/ui/take-insights.js`, from the take's own `pts` and `tim`.
  `S.takes` also holds **sessions** (3.2.47, `js/ui/sessions.js`): `{ no, kind, parts }` without `data` or `pts`, all repeats of a playthrough
  or a loop. Going over all recordings: `S.takes.flatMap(recordingsOf)`. A repeat is graded in `endTake()`, while its song is still open.
- Small things the device remembers (`pc-…` keys in localStorage) go through `js/prefs.js` (`readJSON`, `readText`, `save`,
  `saveJSON` with the words for what is saved): a failed save is then said once. Older modules still call `localStorage` themselves.
- New-song wizard (3.8.0): `js/ui/setup-guide.js` has the steps (`setupSteps()`: done, ready, needs), `js/ui/wizard.js` the screen. `S.setup` = which steps
  are done or `skipped`, saved with the song; a finished step calls `setupMark(k)` and nothing jumps. The controls of a step are the Editor's own: `BORROW` moves
  them in, `giveBack()` puts them back; `close()` and `show()` are the only ones that call it. `body.dataset.wiz` = the page that shows.
- Separating (`js/ui/separate.js`): `S.sep.token` counts up with every new separation or Cancel; an older answer is dropped.
  Its test swaps the engine (`#sepWorkerSrc`) for a stand-in and answers the model addresses with 404: never download the real model in a test.
- Choosing songs from a list (new, restored, old ones): `pickList()` in `js/ui/pick-songs.js` (3.3.0). An **old song** has a `base` (it came
  from the link) and is not in the share file any more (`oldSongs()` in `js/choices.js`). It is removed with `libDel()` only, never
  `forgetSong()`: that would keep it away when the moderator shares it again.
- Admin and member tips: `js/ui/admin.js` (`paintAdmin()` after any key or part change; it also shows or hides the shield `#adminBtn`). The moderator's tools are in `#adminScreen`; unlocking and the approver's box are in Settings (`#leadPanel`) (3.4.0); the usage count:
  `js/ui/usage.js` (members only, after a yes). `tests/test_admin.py` has a pretend inbox with the keys MODKEY and APPKEY.
- The volumes (`#volGuide`, `#volBack`, `#volTone`, `#volMet`, and `#volTake` for your voice in an open take, 3.2.42) sit in the sound pop-up on the graph (`js/ui/sound-pop.js`, 3.2.37), not in
  Settings. A switch there only opens the pop-up; on/off goes through `toggleGuide`, `toggleBack`, `toggleTone`, `toggleTake` (index.html) and `toggleMet` (`metronome.js`).
- Warm-ups (3.5.0): the four fixed ones and `VOICE_TYPES` (low, passaggio, high) are tables in `js/lib/warmup.js`; a new one is one more entry in `WARMUPS`.
  `S.cur.warmup` = the id of the open one. **Voice type** (Baritone …, `pc-warmtype`) is the singer; **Warm-up voice** (Bright …, `pc-warmvoice`) is the app's sound.
- The Editor's two tools (`#editBtn`, `#edTimeBtn`, class `ed-tool`) are in the play row (3.14.0); their words and on/off only through `paintTool()` (`js/ui/edit-view.js`).
  `#edFold` holds the member's tip and Sounds off. What stands below the graph and may scroll goes into `EXTRAS` in `js/ui/graph.js`, or the graph gets lower than in Listen.
- While editing, a key without a selection changes the note on the orange line (3.15.0: everywhere; `noteOnLineTo()` in `js/ui/note-editor.js`, `noteAround()` in
  `js/lib/onsets.js`). So nothing may cover the keys or change the graph's height by itself then: `#repOffer` lies on the graph.
- Edit target line on a phone (3.6.0): `js/ui/edit-view.js` moves the note tools onto the graph (`#edOver`, `body.note-view`) and back;
  a new note tool goes into a group in `.ed-grps` and needs a place in the note-view part of `css/editor.css`.
- Only `js/mic.js` opens the microphone, through `startMic()` and `stopMic()`. Finding the note (`js/lib/live-pitch.js`) and choosing the microphone
  (`js/mic-choice.js`) are shared with Keys, which opens its own (`keys/js/mic.js`).
- Voice ranges and finding the pitch line: `js/ranges.js` (`rangeKey`, `curRange`, `pitchLineOf`); a new target line is set
  only with `setTarget()` (`js/ui/note-editor.js`).
- Offline (`sw.js`, since 3.1.13): one set of code files per version (`pc-app-set-3.1.13`). The page is fetched past
  GitHub's copies and its `APP_VERSION` decides the set; every code file is fetched as `file?v=<version>`. Fonts and pictures
  are kept once (`pc-app-extra`), as are Keys, the PDF reader and `links.json`. `tests/test_file_sets.py` plays uploads,
  GitHub's old copies and a weak signal; it shortens the wait before a set is filled by finding `fill(v, 20000)`.
- `js/lib/music.js`, `js/lib/pitch.js`, `js/lib/live-pitch.js` and `js/mic-choice.js` are shared with Keys (`keys/`). Keys needs something new from there? Put it in a new
  file: with an old saved copy of a known file, Keys would not start (22/12/2026); `tests/all.py` runs the Keys tests too.
- Anything that replaces the open song first asks `reviewBlocks()` (`js/ui/review.js`), then `await leaveEditor(…)`
  (`js/ui/edits.js`); both can say no.

## Before every push
1. **Tests, in two speeds (chosen 21/12/2026, while nobody uses the app; on GitHub since 22/12/2026, `mobile.md` §15):**
   - **Each request, here:** `python3 ../app-standards/tests/check_public.py`, `python3 ../app-standards/tests/lint.py` (the shared linter: its
     files are in `tests/lint.json`, old findings in `tests/lint.known.json`), `python3 tests/check_code.py`,
     `node tests/unit.mjs` and the Playwright tests of the screens the change touches (2–5 minutes), then push, so Tõnis
     can try it on his phone.
   - **After each push, on GitHub** ("Test and publish"): the quick tests, then it goes live, then all of `tests/all.py`
     in six parts side by side. Tõnis never waits for the parts (his wish, 22/12/2026): deliver when *2 Publish* is
     green, and look at the parts of the last push when starting the next request. A red part is fixed first.
   - **At the wrap-up:** every part of the last push is green. No full run here any more; a newer push stops the parts of
     the older one, so the last push is the one that counts.
   - **When members use the app again** (Tõnis says so, or the usage count shows phones): push to a `try-…` branch first
     (all tests, nothing published), and to `main` only when every part is green.
   - A new test file goes into `RUNS` in `tests/all.py`, or GitHub never runs it. Single test files can hang: give each
     a `timeout` and write its output to a file, so you see where it stopped.
2. Raise `APP_VERSION` in `index.html`. Keep the line exactly `const APP_VERSION='x.y.z';`: installed apps search the
   page for that text to find updates. Never go below 3.0.0: versions before it ("2026-12-17 a") compare as text, and only "3…" looks newer to them.
   Since 3.0.0 versions are compared number by number (`js/lib/version.js`), so 3.1.10 is newer than 3.1.9.
   A new screen, menu or window also goes into `tests/phone.config.json` (shared phone checks, `mobile.md` §14).
3. A new file goes into `APP_FILES` in `sw.js`, or the app breaks offline (`test_offline.py` checks it). A file taken out of
   `APP_FILES` stays on the site until every phone runs the new version: older service workers fetch the next version
   with their own list, and one missing file stops that (21/12/2026, the Atkinson font).
4. Update CHANGELOG, TODO and README together with the code, and Help in Settings (`#laneHint` and the text after it in the script) when what it describes changes. Afterwards follow the "Test and publish" run (`mobile.md` §15).

**Rollback:** revert the commit and publish it with a *higher* version number; phones only move forward.

## Traps that cost time
- **The graph takes the room the page leaves** (`laneH()` in `js/ui/graph.js`, with an `EXTRAS` list of what may scroll
  below it), and it redraws whenever the page changes height. So anything new under the graph changes its size; a test
  that makes the page longer puts its spacer inside an extra (`tests/test_touch.py`), and a stand-in object (`S.sug`)
  needs every field the drawing reads (`changes`). Both cost a failed run on 20/12/2026.
- After editing the page's script, run `tests/check_code.py` before single tests: a missing bracket stops the whole app,
  and the single tests then fail with confusing errors (3.2.5).
- GitHub hands out old copies for a few minutes after an upload: solved by `sw.js` (`file?v=<version>`, 3.1.13); `js/errors.js` loads once more if needed.
- Chrome's own memory copy on reload and which file a page really ran: `mobile.md` §7 and §14. Here `askAgain` in `sw.js`
  does the first; `tests/test_file_sets.py` shows the second.
- A module the unit tests load (`js/lib/`, `js/state.js`, `js/choices.js`, `js/bookmarks.js` …) never imports from `js/ui/`:
  screen modules need a page, and `tests/unit.mjs` then fails in Node (3.1.11: `partOf` moved to `js/state.js` for that reason).
- `tests/test_file_sets.py` compares with an old `sw.js` from git history (`git show 934c6c4:sw.js`): in a shallow clone
  (`--depth 1`) it fails with "the 3.1.12 service worker is there to compare". Run `git fetch --depth=200 origin main` first (20/12/2026).
- **Space and the arrow keys are caught on `document` (capture) before any element sees them** (`index.html`, keyboard while
  practising): Space is play/pause everywhere, also on a focused line or header of the lyrics sheet. An element's own
  key action uses Enter (21/12/2026: a header's Space handler never ran).
- **A menu that closes on a tap elsewhere listens to `pointerdown` with capture** (`js/ui/practise-menu.js`): the graph
  keeps its touches to itself, so no `click` ever comes from there and the menu stayed open (3.2.25).
- **Style a bar's own buttons with `>`** (`.sheet-nav > button`, not `.sheet-nav button`): menus open inside these bars, and a
  broad rule also squeezes the menu's rows (22/12/2026, the Bookmarks menu in the lyrics sheet, three places).
- A `//` comment swallows the rest of its line: `tests/check_code.py` finds it.
- Names inside the module are invisible to tests. Those that tests need are listed at the very end of the script
  (only active on `localhost`).
- In Playwright, `full_page=True` screenshots switch off touch mode, so button sizes measured after one are wrong.
- `page.evaluate` waits for a returned promise: start anything that opens a dialog with `void`.
- Lock screen (Android): some phones show only the title and the picture, so anything important goes there (`mediaMeta()`).
  The play/pause symbol follows whether sound is running, not what the app reports, and the headset button needs that sound:
  one or the other (setting "Headset button can resume playback"). Tried both ways in Nov 2026, don't try again.
- **Update** in the app loads songs. A new app version comes through the banner, or by closing and reopening the app; the
  small number under the title says which one it is. Ask for that number first when a fix "does not work" on a phone.
- Read `localStorage` lists again right before saving them; another task may have changed them during an `await`.
- **While a slowed-down speed is being prepared, `#play` is disabled** (`js/ui/speed.js`): a test that presses Play again at
  once clicks nothing. Wait for `!$('#play').disabled && !S.prepP` first (21/12/2026, three debugging runs).
