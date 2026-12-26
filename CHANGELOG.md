# Changelog: Part Coach

Earlier changes are in the git history.

## 3.16.4 (26/12/2026)
- **After an up or down flick on the graph the page scrolls on, also when the phone is busy.** The finger's own time counts now, as for the song.
- **Fixed (moderator): accepted changes that could not be saved were called "Saved".** The app now asks to free some storage and try again, also for Apply all approved and for your own edits that you put back.
- **Fixed: a declined suggestion is put back at the next check** when there was no room to save the song the first time.
- A review key, an approver key or your answer about the usage count that could not be kept no longer looks as if it was.
- Other settings and lists that could not be saved say so.
- Cleanup: the short buzz of the phone is in one file (`js/ui/haptics.js`).

## 3.16.3 (26/12/2026)
- **A tap that catches a flick only stops it (your wish).** The song stays paused, or plays on from there if it was playing before the flick. Holding the finger still keeps the graph still and sets no loop. The same when the page is still scrolling after an up or down flick on the graph.

## 3.16.2 (26/12/2026)
- **Moving to another phone no longer leaves edits behind without saying so.** Save my things: when an edit cannot be sent, the app names the song and the reason and asks before it saves the file (Try again, Save without them, Cancel). Without internet it says that the suggestion waits, not that it was sent.
- **Load my things no longer says "Loaded" when there was no room.** It says what is missing and to keep the old phone.
- **Fixed: a suggestion could get lost** without internet and with full storage: it counted as sent, but was not kept.
- A setting that could not be saved (a volume, a switch, the microphone …) says so.
- When the last song cannot be opened at the start, the app says why the warm-up is there instead.

## 3.16.1 (26/12/2026)
- **Fixed: very old songs could lose their audio, lyrics and target line.** On a device without a saved list of parts, songs from before there were parts got the part Tenor, and the short list entry was saved over the whole song. Now only the part is changed.
- **Fixed: songs that cannot be read no longer look as if they were gone.** After a read error the share file or backup was made with the songs read so far, or the app said the library was empty. Now sharing, backup, updates and restoring stop and say why, nothing is saved, and Songs says that the songs could not be read.
- When the storage is full, the app says that the separation model could not be kept, and an old list of song names is not used at the next start.

## 3.16.0 (24/12/2026)
- **Phone held sideways: a full screen button under mute (your wish).** One tap hides the browser's address bar and the phone's own bars; the same button, or the phone's Back, brings them back. Turning the phone upright ends full screen too. An iPhone cannot do this, so the button is not shown there.

## 3.15.1 (24/12/2026)
- **When a recording has played to its end, the playhead goes back to its start (your wish),** so you see the beginning again and can press Play or look at it. Stop in the middle, or Listen on one section, leaves the playhead where it is.

## 3.15.0 (23/12/2026)
- **A key changes the whole note on the orange line everywhere (your wish):** also with the phone upright, and with a click on a laptop. While you edit and the song is paused; with a selection a key fills the selection, as before.
- **The question about repeats stands on the graph, no longer under it,** where the note you changed is not. Before, the graph got lower half a second after an edit, and the next key you tried was the wrong one.
- Cleanup: three buttons that were never shown (Play, Key and Loop this in the note tools) are out of the code.

## 3.14.0 (23/12/2026)
- **The Editor's two tools are in the play row (your wish),** in the place of Repeat song and Bookmarks: **Notes** (Edit target line) and **Lyrics** (Time lyrics), on a laptop with their full names. So the graph is as high as in Listen and Practise.
  - They stay where they are and turn into **Done** and **Stop**. Bookmarks is in Listen and Practise only.
  - Members find the tip and Sounds off below the status line; they no longer take room from the graph.
- **Editor sideways: a key changes the whole note on the orange line (your idea),** also the part that has gone behind the keys. Open Notes, pause on the note, tap its right key.
  - Tap another key and the same note changes again; one Undo brings the old note back. With a selection, a key fills the selection, as before. While the song plays, a key only sounds.
- **Editor sideways: the orange line is on the keys again (your wish),** as in Listen and Practise, and the lyrics have the whole top line.
- The question about repeats stands under Undo, so the keys stay free to try another note.
- Fixed: sideways in the Editor, the keys under the words of the current lyric line did not react.
- The graph no longer gets a few pixels lower when something stands below it (recordings, the Editor's lists). The Bookmarks button on a laptop is as big as its neighbours.

## 3.13.1 (23/12/2026)
- **Editor sideways: ▲ Line, ▼ Line and Cut stand in one column (your wish).** Fill, Remove and ✕ come beside them when something is selected, so no button moves.

## 3.13.0 (23/12/2026)
- **Phone held sideways: the Editor has falling notes too (your wish),** in the same layout as Listen and Practise. Before, the bars covered most of the graph there.
  - **Edit target line** and **Time lyrics** stand in the line above the graph, next to the time.
  - **The note buttons turn with the notes:** higher is to the right (◀ ½ and ½ ▶, Oct), later is up (▲ Line, ▼ Line). The pitch buttons are in a row above the keys, the others at the left edge, and the lyric labels at the right edge.
  - **The playhead is a little above the keys** in the Editor, so what you just heard stays in sight: pause, select it, fix it.
  - The question about repeats lies over the piano, so no button moves while you tap.
  - Time lyrics has Back, Skip, Undo and Place here in one row under the keys. If you edit notes in between, the timing waits until Done editing.
  - Pitch line, Beat grid, Lyrics editor and the list of timed lines are there when you hold the phone upright.
- Sideways, an edit no longer shifts the piano keys as long as the song still fits on them.
- The times in the question about repeats are easier to read in dark mode.

## 3.12.8 (22/12/2026)
- Inside: finding the sung note (`js/lib/live-pitch.js`) and choosing the microphone (`js/mic-choice.js`) are files of their own, so Keys uses the same ones. Nothing changes when singing.

## 3.12.7 (22/12/2026)
- **Practise → ⋯ → Intervals (your wish):** interval practice opens at once: *Guess* the interval you hear, or *Sing* it. Before, it was only inside Key → Bigger keys. A playing song pauses; Back or ✕ goes straight back to Practise.
- Fixed: the hint to turn the phone no longer lies over the interval exercise.
- The answers are 44 px high, the octave names on the keys a little larger; on a very low screen the exercise gets the whole height.
- Fixed: Space on a button of the interval exercise presses that button; it started the song.

## 3.12.6 (22/12/2026)
- **Phone held sideways: the dot of your voice is on the piano keys (your wish),** no longer on the orange line. Between two notes it stands between their keys, as before.

## 3.12.5 (22/12/2026)
- **Phone held sideways: the piano keys look more like a real piano (your wish).** A song with a small range now shows more keys around its notes instead of very wide keys. Two fingers on the keys still change it for one song; Auto goes back to this view. Upright stays as it was.

## 3.12.4 (22/12/2026)
- **Phone held sideways: the play buttons are in the upright order, turned with the phone (your wish):** from the bottom up Previous, Play, Next, Start over, Repeat song (or ⋯), Bookmarks.

## 3.12.3 (22/12/2026)
- **Phone held sideways: Songs is the lowest tab (your wish),** then Listen, Practise and Editor upwards, like the upright bar turned with the phone.

## 3.12.2 (22/12/2026)
- Cleanup: the styles of the windows are in one place (`css/windows.css`); the old frames in `index.html` that they overruled are gone. Nothing changes on the screen.

## 3.12.1 (22/12/2026)
- Settings starts with Delay, then Sound again; Appearance comes after Microphone.

## 3.12.0 (22/12/2026)
- **Dark or light (your wish):** Settings → Appearance: *Same as this device* (as before), *Dark* or *Light*. It changes at once and is remembered on this device. Printed lyrics stay light.

## 3.11.4 (22/12/2026)
- **Lyrics sheet: smaller, quieter buttons (your wish),** upright and sideways: muted pictures without a grey box, a soft teal when something is on, and a smaller Play. You still tap them on 44 px. The lyrics get a little more room.

## 3.11.3 (22/12/2026)
- **Phone held sideways: Settings, mute and the title stand at the left edge (your wish),** the title turned by 90° and reading upwards, with the version number. The lyrics get the whole top line; only the time stands at its end.

## 3.11.2 (22/12/2026)
- **Phone held sideways (your wishes):**
  - The sound switches, the microphone and the speed are at the lower right of the graph, in the same pattern as upright.
  - **The left side is free:** the tabs are a slim column at the right edge, beside the play buttons, like the bars of the upright page turned. The song name, the time, mute and Settings share the top line with the lyrics. The graph is about 90 px wider again.
  - Only warnings show, in a line below the keys; everyday messages, the version number and Admin are there when you hold the phone upright.

## 3.11.1 (22/12/2026)
- **Phone held sideways (your wishes):** the note readout, the sound switches, the microphone and the speed are on the graph again, see-through as in the upright view. They stand at the top, where the notes are still far away. The play buttons are smaller and in one slim column, so the graph is about 100 px wider.

## 3.11.0 (22/12/2026)
- **Lyrics sheet on a phone held sideways: the buttons stand in two narrow columns (your wish),** so the lyrics get the whole height. Left: melody shapes, A− and A+. Right: Close on top, then Bookmarks, Voice and Play. Upright and on a laptop the buttons stay where they were.
- Fixed: with the melody shapes on, their button was teal on teal and hard to read.

## 3.10.2 (22/12/2026)
- **Phone held sideways (your wishes):** the piano keys are about a quarter shorter, so the falling notes get more room. The song map stands on the right of the graph. Previous song, Next song and Start over are right above Play; Repeat song (or ⋯) and Bookmarks are above them.

## 3.10.1 (22/12/2026)
- **Phone held sideways: the piano looks like the keys in the upright view (your wish):** the same colours in dark and light, the same note names, and the same teal mark on the target note. Before, it was black and white.

## 3.10.0 (22/12/2026)
- **Phone held sideways: the notes fall onto a piano (your idea).** In Listen and Practise the graph lies down: the notes come from the top and land on the keys at the bottom, low notes left, high notes right. Before, only a narrow strip of the graph was left.
  - **Left:** song name, mute and Settings, messages, the tabs. **Right:** the note and your pitch, the sound switches, microphone and speed, the play buttons with Play under your thumb. The song map stands beside the graph, with the start at the bottom.
  - The keys play when you tap or slide on them, as before. At the front the white keys are equally wide, as on a real piano; at the back each key is exactly under its notes.
  - The same fingers as upright: tap = play or pause, pull the notes down or push them up to move in the song, two fingers = zoom, hold = loop. The zoom sideways is remembered on its own.
  - The Editor, a tablet and a laptop keep the usual page. Your recordings and a check-up's report show when you hold the phone upright.

## 3.9.0 (22/12/2026)
- **All windows look like the main tabs now (your wish):** soft buttons without frames, the same title and ✕, and the main step as a big teal button in the last row. This covers every question and list, Check-up, New bookmark, Keyboard shortcuts, the suggestions, Measure delay, the waiting circle and the full-screen piano.
- **The key window has no Pedal button any more (your wish).** Play the scale and Bigger keys stand side by side under the keys, Show key is one line below. A key stops when you let it go. The full-screen piano (Bigger keys) keeps its pedal.
- The note names on the keys of the key window are a little larger.
- Fixed: the pitch meter in interval practice was light grey in dark mode.

## 3.8.0 (22/12/2026)
- **A wizard for new songs (your wish):** Admin → Separate a new song now opens a full-screen wizard with one step at a time: Song, Separate, Lyrics, Other parts, Smooth, Tempo, Align, Play through, Share.
  - **The first page** asks for the song file, its name, the part, the voice range and, if you like, the lyrics PDF. The PDF is used when the separation is ready. You can also drop the files on the page.
  - **The graph and the buttons of a step are on one screen.** Before, the steps were in Admin and their buttons in the Editor.
  - **Back, Skip this step and Next** at the bottom. The one teal button is what to do now; Next says what is missing. Skipped steps show a dash and can still be done.
  - After Smooth or Align you stay on the page and see the result; Undo is next to the button. Before, the app jumped on by itself.
  - Close at any time: everything is saved. **Continue set-up** in Admin or the Editor goes on where you stopped. Close asks first while a song is being separated.
  - On a phone: the same wizard, with the graph on top and the step under it.
  - Keys: Enter = next step, Esc = close.
- The list "Set up this song" in Admin and its pulsing buttons are gone; the wizard replaces them.

## 3.7.2 (22/12/2026)
- **Help in Settings is up to date again:** the four warm-ups, your voice type and Listen first; warm-ups are not recorded; Update asks about songs that are no longer shared; editing notes on a phone (the graph fills the screen). Sound → More info says what Warm-up voice is.

## 3.7.1 (22/12/2026)
- **Warm-ups: the example comes before every chord (your wish),** not only once per exercise: listen, chord, sing, a step higher, listen, chord, sing. A warm-up now takes 4½ to 5 minutes.
- Still quick to make: the voice sings once and is copied for the example, and each chord is made on its own.

## 3.7.0 (22/12/2026)
- **Warm-ups: hear the line before you sing it (your idea).** Each exercise starts with an example: the app sings the line over its chord while the lyrics bar says **Listen first**. Then you sing it; the next repeats are the same line a step higher or lower, with the short chord as before. A warm-up is about half a minute longer.
- The example is on Backing, so you hear it also with Voice off.

## 3.6.0 (22/12/2026)
- **Edit target line on a phone: the graph gets the screen (your wish).** It is almost three times as high (613 instead of 220 px on a 412 × 820 phone).
  - The note buttons are see-through and float on the graph: Undo, Redo and Done editing on top, pitch at the right edge, the rest at the bottom.
  - Buttons that need a selection (Fill, Remove, ✕, ▲ ½ …) show only when there is one. A small label then shows its time and the note Fill writes.
  - The app name, song name, mute, Settings and the big lyrics line are hidden while you edit; the header also while you time lyrics. Done editing brings them back.
  - Time lyrics, Sounds off and Suggest my edits wait until you are done; Done editing asks about edits that are not sent, as before.
- On a laptop nothing changes.

## 3.5.3 (22/12/2026)
- **Warm-ups are not recorded (your wish).** Play has no red dot there, and nothing is added to Your recordings, so warm-ups no longer push out takes of your songs. You still see the dot while you sing and your line when you stop. Songs are recorded in Practise as before.

## 3.5.2 (22/12/2026)
- **The play row is the same in Listen and Practise (your wish):** Start over sits next to Next song in both tabs. Repeat song (Listen) moved one place to the right, where Practise has ⋯.
- **Warm-up slides are one smooth line (your wish):** no gap at the top of a siren or a slide, neither in the voice nor on the graph, and the turn is round instead of a sharp corner.

## 3.5.1 (22/12/2026)
- **The shared phone checks now run for Part Coach too** (six screens and six menus or windows; on GitHub after every push). They found, and this version fixes:
  - Lyrics sheet: Show all shapes, A−, A+ and Close are 44 px high (they were 40).
  - The numbers on Songs and Bookmarks, the version number and Auto on the keys are 12 px (they were 11).
  - Screen readers: the Bookmarks button says its name and number (it said only the number), and every row of its menu is read as part of the menu.
  - Admin: the grey explanations are darker, easier to read in light mode.
- Cleanup: the live scores, hidden since 3.2.25, are out of the code; so are 12 unused style groups and 18 `export` words nobody needs. Nothing looks different.

## 3.5.0 (22/12/2026)
- **Four fixed warm-ups instead of the daily mix (your wish):** ⋯ → Warm-up opens a window with **Whole voice**, **Lower register**, **Passaggio** and **Higher register**, about 3 minutes each, the same every time.
- **Your voice type** (Soprano, Mezzo, Alto, Tenor, Baritone, Bass) decides the notes. It starts from the part's name and the phone remembers it. Before, bass, baritone and tenor all got A2 to C4, which never reached a man's passaggio.
- **A waiting circle shows at once** while a warm-up is made (your wish), also after changing the Warm-up voice.
- **Made about 4× faster** (0.7 s instead of about 3 s on a slowed-down computer): one voice sings all notes, instead of a new sound source for every note.
- Removed: the syllables of the day and the three harmony exercises.
- A warm-up that is ready only after something else was opened is dropped.

## 3.4.0 (22/12/2026)
- **Admin has its own button (your wish):** a teal shield at the top right, next to Settings. It is there only while admin is unlocked with the review key, so you see at once which device has admin rights. It opens all the moderator's tools in their own screen; Close, Esc and Back close it.
- Settings is only settings then. Unlocking stays at the bottom of Settings and opens Admin right away; **Lock admin on this device** (at the end of Admin) takes the shield away. Approvers keep their part in Settings and have no shield.
- Tests: the microphone check waits until the note is heard (a fixed half second was too short on a busy machine, also before this version).

## 3.3.0 (22/12/2026)
- **Old songs leave the phones (your wish):** when songs are no longer in a part's share file, members' apps see it as an update ("3 old songs no longer shared") and ask **Remove old songs?** with a tick list.
  - Songs with a member's own edits that were not sent start without a tick; a member's own songs are never in the list. Songs they keep are not asked about again. Closing the window removes nothing; it asks again later.
  - Was a removed song open, another one of the part opens. A song you share again one day comes back as a new song.
  - The moderator's own phone is never asked: delete songs there in the Songs tab.
- **Restore: choose which songs (your wish).** Restore from a file and Restore from the Dropbox link show the songs in the file with ticks, so one old song can come back alone. From a whole-library backup only the bookmarks of the chosen songs come along. A wrong file is refused before any question.
- Inside: one tick list (`js/ui/pick-songs.js`) for new, restored and old songs.

## 3.2.58 (22/12/2026)
- Wording: the share window says "in the Songs tab" (it still said Song library).

## 3.2.57 (22/12/2026)
- The graph in the Editor is a little higher again (the two buttons under it take less room).

## 3.2.56 (22/12/2026)
- **Lyrics sheet: a tap on a line goes there (your wish).** The playhead moves to the start of that line; if the song is playing, it goes on from there. Holding a line still loops it.
- **Melody shapes only with the button** Show all shapes / Hide all shapes: for every line or for none. The phone remembers it per song. Single lines you had open before are closed.

## 3.2.55 (22/12/2026)
- **A calmer Editor (your wish),** in the look of the other tabs:
  - **Edit target line** and **Time lyrics** stand right under the graph and stay there: Done editing and Stop timing are where you tapped (they slid out of sight below the note tools).
  - The note tools fill the width in straight rows, without the green block behind them.
  - The moderator's tools are two folds, **Pitch line** and **Beat grid**, above the Lyrics editor: no boxes in boxes, buttons of equal width, the name of a setting left and its control right. The phone remembers which ones you opened. The set-up guide opens the one it needs.
  - Use these lines is teal only when you changed the text. Shorter texts; no CAPITAL label.
- "Tap to time" in the Lyrics editor is now **Time lyrics**, the same name as the button under the graph (it does the same).

## 3.2.54 (22/12/2026)
- **Fixed: the Bookmarks menu in the lyrics sheet was cut off at the left on a phone** (since 3.2.50). It now stays inside the screen.

## 3.2.53 (22/12/2026)
- **Play in the lyrics sheet mirrors the tab you are in (your wish):** in Practise it has the red dot and, while recording, the square, exactly like Play on the main screen; in Listen it is a plain Play.

## 3.2.52 (22/12/2026)
- **Calmer Settings (your wish),** in the look of the main tabs: no boxes in boxes, soft buttons, the name of a setting left and its control right, no CAPITAL labels.
- **All texts there gone through,** shorter and in the words of the new layout:
  - Measure delay comes first, then the two delays it sets, each with its own explanation.
  - How colours and feedback work now matches the Feedback you choose (it said 50 cents and 80 ms for everyone, and spoke of a live score that is gone).
  - The microphone's "More info" inside "More info" is one short text. Usage count is part of Privacy. Keyboard shows only on a computer.
  - Help starts from the Songs tab and covers bookmarks, practice sessions and the lyrics sheet; the help for editing was wrong in two places (lyric labels are at the top; a long press inside the selection clears it).
  - "Pitch lane" is "graph" everywhere. The credits and version are at the very bottom.
- Fixed: the main buttons on the Songs tab (Add these songs) had lost their teal in 3.2.51.

## 3.2.51 (22/12/2026)
- **A cleaner Songs tab (your wish),** in the look of the main tabs: no boxes, one line per song, so about twice as many fit on the screen.
  - The part is chosen at the top, next to the title. Song names no longer repeat it ("Angels", not "Angels - Tenor").
  - A tap opens a song; the open one is teal and says so. **⋯** shows the rest: when it was added, how your suggestion went, Practise and Delete.
  - Add songs and the backing of the open song are below the list, with calmer buttons; the notes about storage are at the bottom.
  - After downloading songs the first one pulses (it was its Practise button).

## 3.2.50 (22/12/2026)
- **Practise this song's bookmarks opens the window first (your wish),** with all of them ticked, so you choose the repeats and the pause before you start. It leaves your own lists alone and remembers its repeats.
- **The lyrics sheet's Bookmarks button is the one of the main screen (your wish):** the ribbon with the number of bookmarks, and the same menu (bookmark this loop or from here, open one, play several in a row, sections). It no longer loops the phrase you are in by itself. A playthrough started there closes the sheet, because Next and Stop are on the main screen.

## 3.2.49 (22/12/2026)
- **Songs is a tab (your wish):** the first one at the bottom, Songs · Listen · Practise · Editor, in reach of the thumb; the header keeps Mute and Settings, so long song names have more room. The number of songs in the part sits on the tab. No Close button: any tab leaves Songs, and so do Back and Esc (to the tab you came from). Laptop: key `O`; `1` `2` `3` stay as they were.
- **In the song list,** a tap on the song itself opens it in the tab you came from; **Practise** opens it in Practise (before, it stayed in Listen when you came from there).

## 3.2.48 (22/12/2026)
- **A calmer Practise bookmarks window (your wish),** in the look of the main tabs: no frames, every setting and every song on one line.
  - One ✕ to close (Back and Esc work too); at the bottom only a big **▶ Start** with how much is chosen above it, always in sight.
  - The list, its pencil and **+** (new list) share one row.
  - A tick box per song chooses all its bookmarks (a dash = some of them); a tap on the name opens them. Before, each song had a Select all or Clear button.
  - Song names have more room: the part ("- Tenor") is named once, above the list.
  - "loops" is now "repeats" everywhere in this window.

## 3.2.47 (22/12/2026)
- **One entry for a whole practice session (your wish).** In Practise, a bookmark playthrough, several bookmarks in a row, or a loop that goes round no longer fills Your recordings with a take per repeat. There is one entry, such as *Practice 3 · 3 bookmarks · 9 repeats · 62% on pitch*. A tap shows:
  - Pitch and Timing for all repeats together;
  - each bookmark from its first to its last repeat (48% → 71%), with solid / nearly / needs work for the last one, and ▶ Listen.
- All repeats count in the numbers; the sound and the pitch line are kept of each bookmark's **last whole repeat**. A pause does not end the session. Bookmarks from several songs come in the same entry; Listen needs their song open.
- A loop sung once stays an ordinary take; an open loop entry shows its last round on the graph. Passages under 1.5 s now count too.
- Opening a recording ends a playthrough that was paused (it could go on in the middle of listening).
- Fixed on the way: a take of another song showed an on-pitch % measured against the open song's melody, and changing Delay compensation graded it against that melody too.

## 3.2.46 (22/12/2026)
- **Play several bookmarks in a row (your wish).** With two or more bookmarks in a song, the Bookmarks menu has **▶ Play several in a row…** in every tab: tap the bookmarks in the order you want (they get numbers), then ▶ Play. Each plays once and after the last it starts again from the first, until you press Stop. ⏮ and Next go round too. *Practise bookmarks…* (repeats, pauses, other songs) stays as it was.

## 3.2.45 (22/12/2026)
- **Your zoom stays when you open a bookmark (your wish).** Before, a bookmark brought back the zoom it was made with. The same in a bookmark playthrough. Bookmarks no longer store a zoom; the one in older bookmarks is ignored.

## 3.2.44 (22/12/2026)
- **See which key you press (your wish).** While you hold or slide a finger on the keys left of the graph, the note's name shows large above your finger, just right of the keys. It follows as you slide and goes when you let go.

## 3.2.43 (22/12/2026)
- Cleanup: the styles of the Bookmarks button stood in two places since it moved to the play row (3.2.39); now in one. Its hidden word "Bookmarks" is gone, and comments name the new places. Nothing looks or works differently.

## 3.2.42 (21/12/2026)
- **Fixed: with a take open, Voice and Backing did nothing visible.** Their pop-up (3.2.37) was hidden while a take is open, so a tap seemed to do nothing. It shows now; Voice and Backing can be turned on and off and set while the take plays. (The test pressed the buttons through code, so it missed this; it now clicks them like a finger.)
- **New: You, your recorded voice (your wish).** While a take is open, a third switch, **You**, sits next to Voice and Backing: on/off and the volume of your own recording, also while it plays. The phone remembers it.

## 3.2.41 (21/12/2026)
- **Practise asks for the microphone (your wish).** Opening Practise with the microphone off asks "Turn on the microphone?": **Turn on microphone** opens Practise and starts listening; **Stay in Listen** (or Stay in Editor), Esc or Back keeps the tab you were in. With the microphone on, nothing is asked.
- The app no longer starts in Practise when the microphone is off: it opens in Listen (a question before you have done anything would be in the way).

## 3.2.40 (21/12/2026)
- **A tap on the graph only closes what is open (your wish).** With a volume pop-up, the speed slider, the Bookmarks menu or the ⋯ menu open, a tap on the graph closes it and does nothing else: the song no longer starts or stops, and the playhead does not move. The next tap plays or pauses as usual.

## 3.2.39 (21/12/2026)
- **Controls closer to the thumb (your idea).** The microphone and the speed under it moved from the graph's top right to its lower right, just above the sound switches. The speed slider now opens to their left.
- **Bookmarks is in the play row,** as its last button, in every tab; the number of bookmarks is a small badge on it, and its menu opens upwards. The readout (note and your pitch) now has the top of the graph to itself.
- On a narrow phone (under 370 px) the play row's buttons are 44 instead of 48, so six fit with room between them.
- Fixed on the way: a tap on the graph did not close the Bookmarks menu (the graph keeps its touches to itself, so the menu never heard of it).

## 3.2.38 (21/12/2026)
- **Feedback starts at Gentle (your wish):** close is good enough (within ¾ of a semitone, note starts within 0.15 s). Before, it started at Normal. A phone where Normal or Strict was chosen in Settings → Feedback keeps that choice.

## 3.2.37 (21/12/2026)
- **The volumes are on the graph (your idea).** A tap on Voice, Backing, Tone or Click opens a small pop-up with that sound's volume and a Turn off / Turn on button. Moving the slider of a sound that is off turns it on. A tap elsewhere, the same switch again, Esc or Back closes it. On a laptop: Enter on a switch opens it with the slider ready for the arrow keys.
- **Settings → Volume is gone.** Your volumes stay as they were (the same saved values).
- Changed: one tap on a switch no longer turns it on or off by itself; that takes a second tap, on Turn off / Turn on. The Voice button in the lyrics sheet still switches at once.

## 3.2.36 (21/12/2026)
- Cleanup (agreed in the wrap-up), nothing changes on the screen:
  - A take no longer keeps its own score (`k.score`); its % comes from its pitch line, like the summary (3.2.35).
  - `S.runFrom` and `S.runTo` are gone (only the old Last run used them), and so is the `.ana-row` style.
  - `js/ui/last-run.js` is now `js/ui/run-numbers.js` (Last run went in 3.2.31). The old file stays on the site, unused, until every phone runs this version.

## 3.2.35 (21/12/2026)
- **One clear summary under an open take (your wish).** Instead of a line, a button, cards and hidden numbers, two lines, each with its number, a colour and plain words:
  - **Pitch 34%** on pitch · mostly flat, about 25 cents (or: sharp and flat by turns, or steady) · hardest note B3 (flat)
  - **Timing 14%** of note starts on time · mostly early, about 120 ms (or: early and late by turns, or steady) · 2 notes not heard
  - the delay tip when all note starts are off by the same amount, as before;
  - **By section**, only when the take covers more than one: each section with solid / nearly / needs work and ▶ Listen.
- **No Loop it** under a take any more.
- Fixed on the way: "right on the target on average" was shown when you were sharp and flat by turns (they cancel out in an average); a direction is now said only when it is clear, and tiny timing differences (like 9 ms) are no longer called early or late.
- The % on pitch in the take's row now counts the same moments as the summary (a take could show none before).

## 3.2.34 (21/12/2026)
- **An open take shows only what belongs to looking at it (your wish).** Gone while a take is open: previous and next song, ⋯ (Warm-up, Check-up, Key), Bookmarks, the speed (also its key `S`), the microphone, and the Tone and Click switches (they don't sound in a take). No loop either: holding the graph sets none, and a loop you had is not drawn (it is back when you close the take). What stays: Play, Voice, Backing, Close take, and **Start over**, which now goes back to the start of the take.
- Fixed on the way: Start over with a take open jumped to the beginning of the song, outside the take.

## 3.2.33 (21/12/2026)
- **Practise: Play and REC are one button (your wish).** In Practise, Play records every run while the microphone is on: a small red dot on Play says so, and while it records Play shows a square (Stop recording). The REC button is gone.
- **Only Practise records.** Listen and the Editor never record (before, REC recorded in every tab). A check-up always records.
- With a take open, Play listens to the take (no dot); Close take and Play records again.
- A run in Practise with the microphone off: the status line says to turn it on to record your run.

## 3.2.32 (21/12/2026)
- **No Voice timing slider under the recordings any more (your wish).** Your takes follow **Delay compensation** in Settings: when you change it, or measure it with Measure delay, or tap the delay tip under a take, every take moves with it. Its pitch line, score and insights follow, and a take that plays goes on from the same place in your voice.

## 3.2.31 (21/12/2026)
- **Last run is gone; a recording now tells you how it went (your wish).** Tap a take in Your recordings: under it you see
  - one line: **% on pitch · cents sharp or flat on average · % of note starts on time**,
  - the delay tip when your note starts were late or early by the same amount everywhere (one tap corrects Delay compensation),
  - **Which sections to work on?**: the take's weakest sections in words, each with **▶ Listen** (that part of your take) and **Loop it** (closes the take and loops it in the song),
  - **Show the numbers**: the details, as before.
  It all comes from the take itself.
- After a run with REC off, the status line says: Turn on REC to look at your run afterwards.
- The Check-up keeps its report as before.

## 3.2.30 (21/12/2026)
- **An open take greys out the rest of the song (your wish):** on the graph and on the song map, everything before and after the take is covered with a grey veil, so you see at once where the take starts and ends.

## 3.2.29 (21/12/2026)
- **Your recordings are for looking at, not only listening (your wish).** Tap a take in Your recordings (Practise):
  - It opens on the graph, paused, with **your pitch line** in its colours (on pitch, close, off). A bar under the song map says which take it is, with **Close take**.
  - **The view stays inside the take:** it opens zoomed so the whole take fits after the playhead, and the playhead cannot leave it (dragging, a flick, the song map, the arrow keys). You can zoom in.
  - **Play listens to it:** your voice, plus the part's voice and the backing as the **Voice** and **Backing** switches say; you can switch them while it plays. At the end it stops; Play again starts from the take's start.
  - **Close take**, Esc, another tab or another song closes it; your zoom comes back, and Play plays the song again.
  - The buttons Voice only, With backing and Like the choir are gone (the switches do that now). The check-up report's "listen" still plays like the choir.
- **No Save button for recordings any more** (not needed).
- Fixed on the way: a take whose slowed-down speed got ready after you had opened another take no longer starts late.

## 3.2.28 (21/12/2026)
- **The graph looks the same in every tab (your wish):** Bookmarks top right, the microphone under it, the speed under the microphone, and Voice, Backing, Tone and Click at the bottom right, in Listen, Practise and the Editor alike.
  - **Listen** gets the speed button (and its key `S`).
  - **The Editor** gets Bookmarks (the same menu as Practise) and the sound switches.
  - **The key is no longer on the graph** (it was beside the mic in the Editor): it is in Practise's **⋯** menu, as before.
- Help in Settings no longer says the speed is only in Practise.

## 3.2.27 (21/12/2026)
- **The Editor has the Listen look (your wish):** its buttons have no frames any more: a soft fill and rounded corners, 40 px high (tapped on 44), as in Listen and Practise. This covers Edit target line and Time lyrics, the moderator's pitch line and beat grid tools, the Lyrics editor and its moderator tools, Back, Skip, Undo and the lyric list's −, + and ▶. The note buttons (Fill, Cut, Remove, ▲ ½ …) stay in their small groups; each group is now one soft block without frame or lines, like the header's three buttons. The main step (Done editing, Use these lines, Place here, Suggest my edits) stays teal. Nothing else changes.

## 3.2.26 (21/12/2026)
- **The graph grows on tall phones** (your wish): it stopped at 460 points and left an empty strip above the play row. Now it takes all the room, in every tab.
- **Practise, on the graph:** the speed button sits under the microphone; the key is no longer there, it is in the **⋯** menu (Warm-up, Check-up, **Key**). The Editor keeps the key beside the mic.
- **No pitch-line button any more** (also no `L` key): while the song plays you see only the dot where you sing; when it stops, your whole line is there to compare (before, a switched-off line stayed hidden after singing too). Listening to a recording shows it as before.
- **Check-up of part of a song without sections:** the dialog offers the whole song, your loop (chosen first when one is set), each bookmark of the song, and **Lyric lines…** with a From and a To list. Songs with sections work as before.
- Help in Settings says where Warm-up, Check-up, Key and the speed are now.

## 3.2.25 (21/12/2026)
- **Practise: the graph is as high as in Listen (your wish).** The panel under the graph is gone:
  - **REC** sits in the play row, next to Start over (a red dot when it records).
  - **⋯** next to it opens a small menu with **Warm-up** and **Check-up**. Esc, Back, a tap elsewhere or another tab closes it.
  - The live scores (Off by, On pitch, On time) are no longer shown while you sing; **Last run** has them after the run.
- **The sound switches (Voice, Backing, Tone, Click) are back in Practise,** at the graph's bottom right as in Listen.
- **Buttons on the graph are smaller and more see-through** (34 instead of 40 high, still tapped on 44), so they hide fewer high notes: the readout box, the corner buttons, the mic and the key, and the sound switches.
- `L` and the pitch-line button now say "my pitch line" (no scores any more).

## 3.2.24 (21/12/2026)
- **Practise has the Listen look (your wish):** REC, Warm-up and Check-up, the buttons in Last run, Your recordings and the check-up and practice-list bars have no frames any more: a soft fill and rounded corners, 40 px high (tapped on 44). The main step (Finish now, Which sections to work on?, Save as practice list) stays teal. Nothing else changes.

## 3.2.23 (21/12/2026)
- Cleanup: the Atkinson Hyperlegible font is no longer saved for offline use (about 68 KB per phone) and left the credits; nothing used it since the lyrics sheet's font list went in 3.2.20. Nothing changes on the screen. The font files stay on the site for now: a phone still on an older version fetches the new one with its own file list, which names them, and a missing file would stop that update.

## 3.2.22 (21/12/2026)
- **Listen, Bookmarks menu (your wish):** no *Practise bookmarks…* and *Practise this song's bookmarks* there any more; they are in the Practise tab's menu (and the Editor's). Bookmarking and opening a bookmark stay in Listen.
- **Calmer beat lines when zoomed out (your wish):** when the beats come closer than about 14 px, only the bar lines (beat 1) are drawn; if even those come closer than about 24 px, every 2nd, 4th … bar. Zoomed in, nothing changes. Without a known beat 1, every 4th beat counts as one.

## 3.2.21 (21/12/2026)
- **Lyrics sheet, columns (your wish):** tap a column's header (SOPS, ALTOS …) to hide that column; it stays as a thin strip with its name turned sideways, tap it to show the column again. One column always stays. The row of part buttons and the ˄ button that folded it are gone, so the top row is just Show all shapes, A−, A+ and Close.
- **Section names** (Intro, Verse 1, Chorus …) are turned sideways and read from bottom to top, so their column is only about 24 px wide.
- The hint "Tap a line… Long-press to loop it" sits under the sheet now.
- Printing leaves the hidden columns out, as before.
- Laptop: Enter on a focused header hides or shows its column; Space stays play/pause, as everywhere.

## 3.2.20 (21/12/2026)
- **Lyrics sheet as a light listening view (your wish):**
  - The sheet button is a see-through teal picture in the top right corner of the lyrics bar (it was on the graph). A tap anywhere on the lyrics opens the sheet, in Listen and Practise (not in the Editor, and not while timing lyrics).
  - In the sheet: no font list and no Print button. A− and A+ stay, in the top row with Show all shapes; the top row is one line now.
  - No previous and next phrase buttons: they looked like skipping to another song. A tap on a line still shows its melody shape; a long press loops it.
  - The bottom row is like the play row: Voice (the same picture as on the graph), a big Play, Bookmark. All buttons have the Listen look: no frames, soft fill, rounded corners, teal when on.
  - The lyrics use the whole width of the screen.
- **Print lyrics sheet** is in the Editor tab, Lyrics editor, next to View lyrics sheet.
- **Bug fix, key window:** after **Find it again**, a key you picked in the list while the search was still running was replaced by the found key when the search finished, so **Use for this song** saved the wrong one. Your pick now stays. Found because `test_beat.py` failed now and then; a new check repeats it every time.
- Test fix: `tests/test_mixed_update.py` waited a fixed 6 s for the app to start after loading again by itself; on a busy machine the start took 5.6–6.6 s, so it failed about 2 runs in 5 (also on 3.2.19). It now waits until the app has started or the banner shows. The app itself was fine.

## 3.2.19 (21/12/2026)
- **Settings (your wish):** the delays come first (Delay compensation, Picture delay, Measure delay), then the four volumes. Then the sounds and the microphone choice, each in its own group. Help moved down, above Admin.

## 3.2.18 (21/12/2026)
- **The target note changes with the graph (your report):** the note above the graph waited for the Voice delay as well, so it changed later than the playhead reached the next note. It now follows the playhead, with the Picture delay like the graph. Off by still compares your voice with the note you were singing against.
- **Songs screen, Kept backings (your wish):** no Save button any more (it saved the backing to your downloads). Choose and Delete stay.

## 3.2.17 (21/12/2026)
- **The readout is on the graph (your wish, to try out):** the row above the graph is gone, so the graph is taller. The target note and your note sit in one see-through box in the graph's top row, left of Bookmarks (and Speed and the pitch-line switch in Practise and Editor). The **mic** is under those buttons.
- **The key is not in Listen any more.** In Practise and Editor it sits beside the mic.
- **Practise:** Off by, On pitch and On time moved into the Practise panel under the graph (shown while the pitch line is on, as before).
- **Rounded rectangles instead of circles:** the play row, the mic and the buttons on the graph have a big corner (14; Play 18).

## 3.2.16 (21/12/2026)
- **Songs screen, second card (your wish):** it is now *Add songs or a backing*. The Lyrics sheet button is gone from it (the sheet opens from the graph and the tabs). **Choose song** became **Add songs**: its menu only adds songs, *From a shared link…*, *From this device…* (a vocals file or a .ntpsession file, before only in Admin) and, when you have shared songs, *Check shared songs for updates*. Opening a song is the song list's job (**Practise** in the first card).
- The song names and bookmarks are no longer in that menu. A bookmark of another song: open the song, then Jump to; or Practise bookmarks… for the whole part.
- After songs arrive through a link, the first song's **Practise** button pulses (it was Choose song), and the messages say "Tap Practise next to a song to open it."
- The link box's button is now **Add these songs**, so it is not mistaken for the Add songs menu above it.

## 3.2.15 (20/12/2026)
- Cleanup: the "lighter buttons" rules of 3.2.10 to 3.2.14 are folded into the original rules instead of overriding them (26 lines fewer; the two heights and the soft fill are tokens in `:root`). Nothing changes on the screen: the computed styles of every visible element on all five screens (phone dark and light, laptop), and the pressed, waiting and on states, were compared before and after.
- `tests/check_code.py` names a syntax error as such ("the code reads").
- New `docs/STYLE.md`: how the app looks, and why.

## 3.2.14 (20/12/2026)
- **No lyric labels along the bottom of the graph (your wish):** the lyrics bar above the graph shows the words. While editing or timing the lyrics, the labels still show at the top of the graph, where you drag them.
- **No empty row under the status line (your wish):** in Listen and Practise the row below it was empty since 3.2.13 and only showed its dividing line; it is gone (it still shows in the Editor and when the end tip appears).
- **Switches on the graph stay a little see-through when on (your wish).**

## 3.2.13 (20/12/2026)
- **Sound switches on the graph (your wish):** Voice, Backing, Tone and Click are round picture buttons in the graph's bottom right corner (a singing person, music notes, a tuning fork, a metronome): see-through when off, teal when on. Their names are in the tooltip and for screen readers. The lyrics sheet button moved up above them.
- **The time sits at the right end of the status line;** the row under the graph is gone, so the graph gets that room.
- Fixed on the way: switching Voice, Backing or Tone wrote its word into the button and would have wiped the picture; it now sets the button's name instead.

## 3.2.12 (20/12/2026)
- **Lighter sound switches (your wish):** Voice, Backing, Tone and Click are rounded pills without frames: soft grey when off, solid teal when on (like Repeat song). The time still fits beside them, also on a narrow phone (360 points).
- **Lighter note arrows:** the ⌃ ⌄ arrows on the note column have no frame, with a see-through fill like the graph's other buttons; they keep their small size.

## 3.2.11 (20/12/2026)
- **Lighter readout row (your wish):** no tinted cells and no lines between them; the target note and the key are teal text with their icon and get a soft fill while pressed. The microphone is a round button like the play row: soft when off, teal when on.
- **Lighter tabs (your wish):** the current tab's icon sits in a soft pill instead of a line on top of the tab.

## 3.2.10 (20/12/2026)
- **Lighter buttons (your wish, after the Claude app):** the play row is round buttons without frames on a soft fill, with even space between them; Play is the one big button (56 points). The header group and the graph's corner buttons lost their frames too (soft or see-through fill). On a laptop the play row stays compact (40, Play 42).
- Not yet in the new look: REC, Warm-up and Check-up, and Voice, Backing, Tone and Click.

## 3.2.9 (20/12/2026)
- **Fixed:** a tap near the lower edge of the song map did nothing; it opened the status line instead (found by Tõnis). Chrome on a phone moves a tap to the nearest thing that looks tappable, and since 3.2.5 the status line, which you can tap, sits right under the map. The map now counts as tappable too, and 10 points below its drawing take a tap as well.
- Test: `tests/test_modes.py` taps 6 points below the map on a touch phone; it fails on 3.2.8 and passes now.

## 3.2.8 (20/12/2026)
- **Readout in four equal cells (your wish):** target note, your pitch, key, microphone, in that order (the mic and the key changed places). In Practise the three scores share the row below equally.
- **The focus ring after tapping the mic stays inside its cell** instead of crossing the card's frame.
- **One size scale (your wish):** the main rows (the readout, the play row, the tabs) are 48 points high; every other button on the main screen is 40 (the header group, the graph's corner buttons, the lyrics sheet button, Voice, Backing, Tone, Click). On a phone the 40-point buttons are still tapped on 44. Two sizes are set once at the end of the styles (`--h-main`, `--h-btn`).

## 3.2.7 (20/12/2026)
- **Song count:** the number on the Songs button sits on the group's top edge, clear of the dividing lines (it crossed one in 3.2.6).
- **Readout (your wish):** no button inside a frame any more. The target note and the key cells are the buttons themselves (tinted, darker while pressed), and the microphone button fills the right part of its cell, edge to edge.

## 3.2.6 (20/12/2026)
- **Header (your wish):** mute, Songs and Settings are one group of three, with thin lines between them.
- **Readout (your wish):** the target note and the key are as high as the microphone button.
- **Listen is calmer (your wish):** the speed button and the pitch-line switch are only in Practise and Editor; their keys (S and L) do nothing in Listen. A speed you set stays when you go to Listen; an open speed slider closes.

## 3.2.5 (20/12/2026)
- **One card (your wish):** the target note, your pitch and the key sit on top of the graph in one card, without the gap between them. Their titles (Target note, You, Key) are gone from the screen (screen readers still say them); the scores in Practise keep theirs.
- **The time is in the sound row**, at its right end, and Voice, Backing, Tone and Click are lower (36 points to the eye, still 44 to tap).
- **Help moved to Settings:** "Expand for info" is gone from under the graph. Settings starts with **Help**: getting started, how editing works (for a mouse or a touch screen) and, while the app is not on the home screen, Add Part Coach to your home screen.
- **The bar at the bottom is slightly see-through,** with a line between the play row and the tabs. In Listen the graph grows until the sound row sits just behind the bar (when the graph is not at its largest already), so it shows through and is one scroll away. The status line moved into the card, under the song map, so it stays in sight.
- Tests: `tests/test_modes.py` checks the Listen layout, the Practise layout and Help in Settings; `tests/test_touch.py` makes its page longer without changing the graph's size.

## 3.2.4 (20/12/2026)
- **Tighter screen (your wish):** less empty space between and inside the panels (top edge, gaps, readout, the row under the graph), smaller header buttons, and a more compact bar at the bottom (play buttons and tabs 48 points high on a phone, the smallest the phone standard allows). On a Pixel 7-sized screen the graph gains about 60 points of height. On a laptop the play buttons stay compact as before.
- Test fix: `tests/test_modes.py` stood in for a review without its list of changes; since the graph redraws when the page changes height (3.2.2), a redraw during that moment could fail in 2 of 4 runs. The stand-in now has an empty list. Real reviews always have one.

## 3.2.3 (20/12/2026)
- **Lyrics on one line (your wish):** a lyric line too long for the bar comes in parts, each on one line: the first part while its notes are sung, then the next. The part waiting below shows what comes next. The bar no longer grows to two lines, so the graph keeps its height.
- **Compact header (your wish):** Part Coach, the version and the song share one row with the mute, Songs and Settings buttons; a long song name ends in "…". The graph gets the room that is freed.
- Inside: `js/lib/lyric-parts.js` splits a line at spaces into parts that fit and works out when each part starts (from the note starts of the line); unit tested. `js/ui/lyric-editor.js` measures the bar once and remembers the parts.

## 3.2.2 (20/12/2026)
- **Play is always in sight (your wish):** Play, previous, next, Repeat song and start over sit in the bar at the bottom, just above the tabs, in every tab.
- **The graph fits the screen:** it takes the room the rest of the tab leaves (at least 220 and at most 460 points high, as before at most), so Listen and Practise fit on a phone without scrolling. Long extras (the info text, the last run, your recordings, the editors' panels) may still scroll below.
- **The status line shows one line;** tap it for the whole message, tap again to fold it. A new message starts as one line; a warning is always shown whole.
- Update and Suggestions are in every tab again on their own row (they were in the play panel).
- Inside: `js/ui/graph.js` fits the graph (`laneH()`, refit when the page around it changes), `js/ui/modes.js` measures the bar (`--dock-h`), `js/ui/messages.js` folds the status line. Tests: `tests/test_modes.py` checks on a Pixel 7 that Play and the tabs are on the screen and nothing scrolls.

## 3.2.1 (20/12/2026)
- **Fixed:** on a phone, turning the microphone off (or on) made the tab bar at the bottom disappear. The bar steps aside only for the keyboard, and the mic button counted as a text field. Now only fields you type into hide it (not a switch, a slider or a pick list). Found by Tõnis on his phone.
- Test: `tests/test_modes.py` now also runs on a touch phone (Pixel 7): tapping the mic keeps the bar, typing hides it.

## 3.2.0 (20/12/2026)
- **New: Listen, Practise and Editor tabs at the bottom; Songs and Settings open from the top bar.** Listen has the sound buttons (Voice, Backing, Tone, Click), Repeat song, bookmarks and the lyrics sheet. Practise has Warm-up, Check-up, REC, the scores, your last run and your recordings. Editor has everything for fixing a note or the lyric timing. On a laptop the keys `1` `2` `3` switch tabs. The phone remembers the tab you were in; a new phone starts in Listen.
- **Changed:** the fold-out panels at the bottom of the page are gone. **Songs** (the library, choosing a song, loading a backing) and **Settings** (with Admin at the bottom) are full screens: tap the list or gear button at the top. Each has a Close button, closes with Esc and with the phone's Back button, and opening a song closes Songs. The pencil button is gone: the Editor tab does its job.
- **Stays as it was:** switching tabs never touches the microphone, the song, the loop or the speed. A check-up, a bookmark playthrough or a review that is running keeps its bar in every tab. Leaving the Editor tab closes an open editor and asks about edits not sent yet; during a review it stays in Editor.
- Inside: `js/ui/modes.js` has the tabs and the two screens; each control says where it belongs with `data-tab="…"` and one CSS rule hides the others. A new `pc-mode` key remembers the tab. Back closes Songs or Settings through the same guard as the other windows. New test `tests/test_modes.py`; the other tests now switch to the right tab or open the right screen first.
- Two fixes on the way: a lyrics editor that was never closed in the page's HTML, and an extra closing tag after Admin.
- Not yet (step 2 of `docs/PLAN-tabs.md`): the Editor's choice of tools, "Jump to" by the time, the tidied bookmark menu, the graph layers per tab and the empty-state lines.

## 3.1.16 (20/12/2026)
- **Changed (your wish):** the Click button is now a simple on/off switch: off, or a click on every beat with beat 1 accented. The 2·4 and beat-1-only choices are gone for now. A phone that had one of them saved starts with the click on.
- Tests: `tests/test_play.py` checks the switch and an old saved choice.

## 3.1.15 (20/12/2026)
- Inside: the admin panel (unlocking as moderator or approver, locking again, a moderator phone switching over to a member's) and the member tips are in `js/ui/admin.js`; the usage count is in `js/ui/usage.js`. Everything gives the same results as before (compared). New test `tests/test_admin.py` with a pretend inbox. `app` holds 14 functions now; the page's script is about 615 lines. Nothing changes on the screen.
- Cleanup: ten imports `index.html` no longer needs, and `app` in three modules that no longer use it.

## 3.1.14 (20/12/2026)
- **Fixed:** a quick flick on the graph could stop dead instead of gliding on when the phone was busy at that moment (drawing, loading). The speed of a flick is now measured with the times the finger actually moved, not the times the app got round to it.
- Tests: `tests/test_touch.py` gives every touch its own time, so a slow moment on the test machine cannot fail the flick check any more (it did once on 20/12/2026); a new check flicks while the page is busy for 300 ms.

## 3.1.13 (20/12/2026)
- **Fixed for good:** one start never mixes old and new app files any more. Every file of a start is now asked for with the page's version number in its address, so GitHub cannot hand out an old copy next to a new page (what broke 3.1.11), and on a weak signal a slow file waits for its own version instead of taking a saved copy of another one. The phone keeps one complete set of the app's code per version; with no internet the app opens from the newest complete set, all of it. Fonts and pictures are saved once and not downloaded again with every update. Files are still asked for from the network first, so updates arrive as before. The loading once more of 3.1.12 stays as a safety net. New test `tests/test_file_sets.py`.
- **Fixed:** after Reload, Chrome could take a script from its own memory instead of asking the app's service worker (it trusted GitHub's "keep for 10 minutes"). Files from the service worker now say "ask again".
- Inside: the voice ranges and finding the pitch line in a recording are in `js/ranges.js`; setting a new target line (`setTarget`) is in `js/ui/note-editor.js`; choosing a part's range (`setPartRange`) is in `js/ui/library.js`. Everything gives the same results as before (compared). New test `tests/test_pitch_line.py`. `app` holds 18 functions now. Nothing changes on the screen.
- Cleanup: seven imports `index.html` no longer needs, and two unused ones in modules.

## 3.1.12 (18/12/2026)
- **Fixed:** just after an update the app could fail to start with "Something went wrong" until Reload (seen with 3.1.11: GitHub still handed out an old `index.html` for a few minutes, next to the new files). Now the app notices this, throws its saved copies away and loads once more by itself. If that fails too, the usual banner shows. The piano sounds stay saved. New test `tests/test_mixed_update.py`.

## 3.1.11 (18/12/2026)
- Cleanup: modules now import 16 functions straight from the module that has them (opening a song, the library and parts, the set-up guide, `loadScript`), instead of borrowing them through `app` (60 places in 23 files). `app` keeps only the 22 functions still in `index.html`. `partOf` (which part a song belongs to) moved to `js/state.js`, so modules without a page can use it. Nine imports `index.html` no longer needs are gone. Nothing changes on the screen.

## 3.1.10 (18/12/2026)
- Inside: loading a vocals file, a Nail the Pitch session or a backing file, Remove, and Add to library are in `js/ui/load-files.js`. Every step shows the same as before (compared step by step). New test `tests/test_load_files.py`. Nothing changes on the screen.
- With this the planned split of `index.html` is done: its script is down to about 690 lines.
- Cleanup: seven imports `index.html` no longer needs.

## 3.1.9 (18/12/2026)
- Inside: separating a new song is in `js/ui/separate.js`; turning sound into MP3 and library format is in `js/encode.js`. Every step shows the same as before (compared step by step). New test `tests/test_separate.py`, the first test of separating: it uses a stand-in model and engine, so nothing is downloaded. Nothing changes on the screen.
- Cleanup: three imports `index.html` no longer needs, and an old section title.

## 3.1.8 (18/12/2026)
- Inside: the moderator's set-up guide for a newly separated song is in `js/ui/setup-guide.js`. Every step shows the same as before (compared step by step). New test `tests/test_setup_guide.py`. Nothing changes on the screen.
- Cleanup: three imports `index.html` no longer needs, and two old comments that described nothing any more.

## 3.1.7 (18/12/2026)
- **Fixed:** times with tenths showed 0:60.0 for 59.96 s and 0:010.0 for 9.96 s (for example "Beat 1 is set at …" in the set-up guide). Now 1:00.0 and 0:10.0.
- If the app cannot remember which song was open last (storage full), it now says so.
- Inside: opening a song and its backings (choose, save to downloads, delete) are in `js/ui/open-song.js`. Every step shows the same as before (compared step by step). New test `tests/test_open_song.py`.

## 3.1.6 (18/12/2026)
- If the list of parts, the chosen part, or a renamed part's share link cannot be kept (storage full), the app now says so.
- Inside: the song library and the parts are in `js/ui/library.js` (part list, new / rename / delete part, the song list, the moderator's song order, move to and copy to another part). Every screen shows the same as before (compared step by step). New test `tests/test_library.py`. Opening a song and the backings stay in `index.html` for now.

## 3.1.5 (18/12/2026)
- If the Warm-up voice cannot be kept (storage full), the app now says so.
- Inside: the warm-up is in its own files: what is sung when in `js/lib/warmup.js`, its sound and opening it in `js/ui/warmup.js`. It sounds exactly as before (compared in 12 versions: 4 parts × 3 voices). New test `tests/test_warmup.py`.

## 3.1.4 (18/12/2026)
- If the phone's storage is full, the app now says what it could not keep: the delays, the lyrics sheet's columns, text size and print choice, a check-up's result, practice lists and where you stopped practising. Before, these were lost without a word.
- Cleanup: one file, `js/prefs.js`, reads and saves everything small the device remembers for bookmarks, the lyrics sheet, the delays and the check-up. The stored names and values are the same, so nothing is lost.
- Cleanup: the test steps `press`, `say` and `open_song` are in `tests/helpers.py` instead of four copies.

## 3.1.3 (17/12/2026)
- **Fixed:** a bookmark without a loop jumped back to the loop that was on before when you pressed Play.
- **Fixed:** opening a bookmark during "Practise bookmarks" left the playthrough running and offered to overwrite a bookmark with the wrong loop. Now it ends the playthrough.
- **Fixed, Practise bookmarks:** two quick taps on Next could play the wrong song, and Next right at the end of a passage skipped a bookmark.
- **Faster:** practising slowly in another song prepares only the passage, not the whole song.
- **Fixed:** the warm-up and songs from a file showed the number of bookmarks of the song before.
- Esc closes the bookmark menu. In the practice list, the keyboard keeps its place when you tick or change something.
- If a bookmark cannot be saved (storage full), the app now says so.
- On phones, the song names in the practice list stand in line on the left.
- Inside: bookmarks and practice lists are in `js/bookmarks.js` and `js/ui/bookmarks.js`, `jump-menu.js`, `practice-lists.js` and `practice.js`. New test `tests/test_practice.py`.

## 3.1.2 (17/12/2026)
- **Fixed, check-up:** a check-up of one section also counted note starts of earlier runs, so "came in late" could be wrong. A passage sung several times is now judged by the last time.
- **Fixed, check-up:** opening another song during a check-up left it running there, with the wrong sections; a report that was just being made could come up in the next song and be remembered for it.
- **Fixed, check-up:** it gave up when you needed more than 6 seconds to allow the microphone. If you open another song meanwhile, it does not start there.
- **Fixed, check-up:** started again while one was running, REC stayed on afterwards. Practising bookmarks ends a running check-up now.
- **Fixed:** a new report could fail while "Show the numbers" of the last one was open.
- Inside: the check-up is in `js/ui/checkup.js` and `checkup-report.js`, the result after a run in `last-run.js`, the judging in `js/judge.js` and `js/timing.js`, finding note starts in `js/lib/onsets.js`. New test `tests/test_checkup.py`.

## 3.1.1 (17/12/2026)
- **Fixed:** two quick taps on recordings of a slower run started both, and one of them could not be stopped. A recording that was still being prepared could also start in the next song.
- **Fixed:** recordings of another song played over the backing of the open song. Now the list names their song; open it to listen (Save always works).
- **Fixed:** a recording got the name of the next song when you opened that one right after singing.
- **Fixed:** after listening to a slower recording, the speed button still showed the old speed.
- **Fixed, slow headphones:** with a delay compensation above 600 ms, "Add … ms" and "Use this for new recordings" set it back to 600.
- **Fixed, Measure delay:** Cancel did not stop the piano; the phone's Back button and Esc did not close the window; Space could start the song behind it; while the browser asked for the microphone the window was empty or old. If the sound was muted, it is muted again afterwards.
- **Fixed:** a single recording longer than 25 minutes was thrown away; the newest one is always kept now.
- Inside: recording is in `js/ui/takes.js`, the delays in `delays.js`, Measure delay in `calibration.js`, your voice while paused in `live-voice.js`; calculations in `js/lib/claps.js` and `wav.js`. New test `tests/test_takes.py`.

## 3.1.0 (17/12/2026)
- **New:** the lyrics sheet also works with lyrics typed by hand, not only with a PDF (your wish). It shows your part, one row per line, with the same melody shapes, loops, bookmarks and printing.
- The hint in the sheet says what to do when no line has a time yet.
- **Fixed:** on a phone with four or more parts in the sheet, the melody shape reached into the next column.
- Cleanup: reading the PDF table (`js/lib/pdf-table.js`) is split into six steps; same result on 600 made-up PDFs.

## 3.0.20 (17/12/2026)
- **Fixed:** a lyrics PDF that was still being read while you opened another song replaced the lyrics and the sheet of that other song. Now it is not used, and the app says so.
- **Fixed:** the part columns of one song's PDF were still offered in the next song; picking one put the wrong lyrics there.
- **Fixed:** Undo after picking another column of the PDF brought the lines back without their timing.
- **Fixed:** a song loaded from a file still showed the lyric lines and the sheet button of the song before.
- **Fixed, lyrics sheet:** hiding one part could hide all the others instead (when all its names were hidden in other songs); the marked line lost its mark when you showed or hid a part while paused; after a rebuild or a new PDF, melody shapes opened under other lines, and sections could keep their old names; A− and A+ went one step past their limits.
- If the sheet cannot be saved (storage full), the app now says so.
- Cleanup: the fold button for the sheet, which was never shown, and its styles are removed.
- Inside: the lyrics sheet is in `js/ui/sheet.js`, `sheet-shapes.js`, `sheet-loop.js` and `sheet-pdf.js`, its calculations in `js/lib/lyric-sheet.js` and `pdf-table.js`, its styles in `css/sheet.css`. New test `tests/test_sheet.py`.

## 3.0.19 (17/12/2026)
- While a song is paused, the lock screen also shows another picture: white pause bars on orange instead of the green app icon. Long song names scroll, so the word "Paused" was out of view most of the time.

## 3.0.18 (17/12/2026)
- The lock screen says "Paused" in front of the song name now. Some phones show only the name, so the line below it was never seen.

## 3.0.17 (17/12/2026)
- While a song is paused, the lock screen says "Paused" under the song name. The symbol itself may stay on Pause: Chrome on Android chooses it by whether sound is running, and the headset button needs that sound (Settings: "Headset button can resume playback").

## 3.0.16 (17/12/2026)
- **Fixed:** every jump while a song played (arrow keys, a tap on a lyric line) started one more drawing loop and the old ones kept running: after five jumps the phone did everything six times per frame, until Pause. Now it is always once, which saves battery and measures your voice once.
- **Fixed:** the screen could stay on after a quick Play and Pause, and it could go dark while a song played after you had left the app and come back.
- **Fixed:** changing the speed again while the first speed was still being prepared left the song paused. Now it plays on.
- **Fixed:** shuffle could jump to a song of another part after you had changed the part.
- **Fixed:** the lock screen kept showing "playing" after Next was refused (during a review), or after Next in a part with only one song.
- Inside: playing is in `js/ui/player.js`, `speed.js`, `loop.js`, `playlist.js`, `metronome.js`, `guide-tone.js` and `media.js` (lock screen). New test `tests/test_play.py`.

## 3.0.15 (17/12/2026)
- **Fixed:** zooming with two fingers while a song plays often left it paused. Now it plays on.
- **Fixed:** a second finger on the graph took over while you dragged a loop handle, a selection or a lyric label. Now the first finger keeps it.
- **Fixed:** a changed note range (the keys on the left) could be lost when you opened the song again or left the app right away.
- **Fixed:** Esc during a right-button drag in the editor caused an error.
- **Fixed:** when two things were saved in one song at the same moment (an edit and a new backing, a new song order, a sent suggestion, making the share file), one of them could be lost. For the moderator this showed as "Nothing to compare with" under "your own edits". Now all changes to a song are saved one after another.
- Inside: touching the graph is in `js/ui/graph-touch.js`, the keys on the left in `js/ui/key-column.js`, gliding and page scrolling in `js/ui/flick.js`. New test `tests/test_touch.py` with real touch events.

## 3.0.14 (17/12/2026)
- **Fixed:** after loading or removing a backing that is longer or shorter than the voice, the song map below the graph kept its old width, so the playhead did not match the melody.
- **Fixed:** zoomed out, the label of a tempo change ("90 BPM") was sometimes cut off.
- **Fixed:** in the editor, a tap where a lyric line had just been removed or hidden caused an error.
- Inside: the pitch graph is in `js/ui/graph.js`, `graph-tiles.js` and `graph-keys.js`, the song map in `js/ui/overview.js`, the colours in `js/ui/colors.js`; which note is the target and how close you are in `js/target.js`, the song time in `js/time.js`. New test `tests/test_graph.py`.

## 3.0.13 (17/12/2026)
- **Fixed:** a tempo you tapped or typed while the app was still "finding the beat…" was replaced by the one it found. The same for a key you chose. Now your choice stays.
- **Fixed:** ◀ ▶ moved the beats but not beat 1, so after a few taps the bar lines jumped to the next beat. Beat 1 moves along now.
- **Fixed:** a tempo changed just before opening the song again, making the share file or leaving the app could be lost.
- **Fixed:** a key found at the moment an edit was saved could undo that edit, or get lost itself.
- **Fixed:** a song opened from a file showed the key of the song before, and kept it when you added it to the library.
- **Moderator:** a changed tempo or key now counts as "Not published yet", like other edits.
- Inside: the beat grid is in `js/beat.js`, its buttons in `js/ui/beat-editor.js`, finding the key in `js/lib/key.js`, the key window in `js/ui/key-view.js`. New test `tests/test_beat.py`.

## 3.0.12 (17/12/2026)
- Cleanup: the old Analyse feature, which nothing opened any more, and the unused names that `tests/check_code.py` listed are removed. Two texts no longer mention Analyse. The check-up works as before and has a test now.

## 3.0.11 (17/12/2026)
- **Changing songs with the editor open** now asks what to do with your edits (keep, cancel, or keep working; members can also suggest them) and closes the editor. Without edits it just closes. The same for bookmarks, the warm-up, opening a file and separating a song.
- **Fixed:** a practice playthrough or a check-up started while the question about your edits was still open. Now it waits for your answer.

## 3.0.10 (17/12/2026)
- **Fixed:** opening another song within half a second of an edit saved the new song's pitch line over the edited song, and lost a lyric edit made in that moment. Every edit is now saved in its own song, also when you leave the app or make the share file right after it.
- **Fixed:** Redo still held the line of the song before and could put it into the song you opened next.
- **Fixed:** Undo of a moved lyric line moved a different line after lines had been added or removed.
- If an edit cannot be saved (storage full), the app now says so.
- Inside: the editors are in `js/ui/note-editor.js`, `line-tools.js` (Smooth, Align, Sensitivity), `lyric-editor.js` and `repeats.js`; undo and saving are in `js/ui/edits.js`, the voice ranges in `js/lib/ranges.js`. New test `tests/test_editor.py`.

## 3.0.9 (17/12/2026)
- **Fixed:** switching the microphone off while the browser still asks for permission did not work: it went on afterwards. Now it stays off.
- **Fixed:** starting it twice at once (the microphone button, then Play, while the browser asks) opened two microphones, and one stayed on until the app was closed. Now there is only one.
- Inside: sound is in `js/sound.js`, the microphone in `js/mic.js`; the piano uses them directly. New test `tests/test_sound.py` with pretend microphones, a Bluetooth headset included.

## 3.0.8 (17/12/2026)
- **Fixed (members):** when an update only brought a deleted backing back, it replaced the whole song, and edits that were not sent yet were lost without a question. Now only the backing comes back; your edits and your own backings stay.
- **Fixed (members):** after postponing an update the Update button disappeared, although the text said to tap it again. It stays now, also after a failed update.
- **Fixed:** opening a short link that is not set up showed no message, because the start-up text covered it. Without a connection the app now says so, instead of blaming the link.
- Inside: share files, links and the Update button are in `js/ui/share-file.js`, `share-links.js` and `updates.js`; what a device remembers about its songs is in `js/choices.js`. New test `tests/test_updates.py`.
- Cleanup: Part Coach and Keys use the same `js/lib/music.js`; the key window's old "bigger keys" code, which nothing could reach, is removed.

## 3.0.7 (17/12/2026)
- **Fixed (members):** "Send them, then update" replaced your edits even when sending them failed. Now the update waits, your edits stay, and the app says why.
- **Fixed (approvers):** while checking a suggestion, "Suggest my edits" offered the other member's change as your own.
- **Fixed (moderator, approvers):** restoring the library, or Done editing, no longer cuts into an open review: the app asks you to tap Finish or Cancel first.
- Inside: the member's side of suggestions is in `js/ui/suggest.js`, asking to become an approver in `js/ui/approver-request.js`. New test `tests/test_suggest.py`.

## 3.0.6 (17/12/2026)
- **Fixed (moderator, approvers):** opening another song during a review left the review open on the wrong song: accepted changes got lost, and Cancel put the first song's line into the second one. Now another song, the warm-up or an update waits until you tap Finish or Cancel.
- Inside: reviewing is now in its own files in `js/ui/`: the review bar (`review.js`), the moderator's inbox, approvers, "sounds off" reports, your own edits and "Not published yet"; messages and dialogs are in `js/ui/messages.js`, the words for each change in `js/lib/changes.js`. New test `tests/test_review.py`.

## 3.0.5 (17/12/2026)
- **Fixed (piano):** Esc closes one thing at a time, like Back: the interval panel, then the piano, then the key window. Before, one press closed everything.
- **Fixed (piano):** closing the piano right after a right answer in Guess no longer plays the next question, and closing it while the browser asks for the microphone no longer leaves the microphone on.
- **Fixed (piano):** the first repeat of a loop starts on time (it was about 0.03 s late).
- Inside: the full-screen piano is now in its own files (`js/ui/piano.js`, `piano-loop.js`, `piano-intervals.js`, `css/piano.css`), key names and chords in `js/lib/music.js`, the shared state in `js/state.js`. New test `tests/test_piano.py`.
- Cleanup: five unused leftovers in the piano code removed.

## 3.0.4 (17/12/2026)
- **Fixed:** a suggestion made while older ones, saved without internet, were just being sent could get lost. Now every suggestion stays until the inbox has it.
- Inside: share links (`js/share.js`), the suggestions inbox (`js/inbox.js`) and comparing two versions of a song (`js/lib/diff.js`) are now modules. New test `tests/test_sharing.py` plays a moderator, a member and an approver with the real inbox script and a pretend spreadsheet.
- Cleanup: eight functions nothing used any more are removed.

## 3.0.3 (17/12/2026)
- Inside, nothing changes for singers: the song library (`js/storage.js`) and the speed change (`js/lib/stretch.js`, `js/lib/fft.js`) are now modules. New tests for the library in `tests/test_storage.py`.
- Cleanup: `wsolaTrack` (no longer used) removed; one Fourier transform instead of two.

## 3.0.2 (17/12/2026)
- **Fixed:** the app looked for new songs on Dropbox every time it came to the front, and every minute while open. Now at most every 5 to 15 minutes, as intended, which saves data and battery.
- **Fixed:** making a backup or share file without songs now says so, instead of saving an empty file.
- A missing app file now shows the error banner.
- Inside: the first five modules moved out of `index.html` into `js/lib/`, with tests. `beats.js`, a copy used for testing, is gone: the app and the tests now use the same file.

## 3.0.1 (17/12/2026)
- **Fixed:** the phone's Back button closes the editor first (like Done editing), then the editor buttons, and only then offers to leave the app. It also closes the speed slider, and it never drops an open review.

## 3.0.0 (17/12/2026)
- **Bigger buttons on phones and tablets:** everything can be tapped in an area of at least 44 × 44 px. On the laptop nothing changes.
- **Keyboard shortcuts:** press `?` (or Settings → Keyboard) for the full list.
- **Clearer questions** before a big download and before replacing a song: the app's own dialog instead of the browser's box.
- **Fixed:** with a question open, Space started the song instead of pressing the chosen button.
- **New version numbers** (MAJOR.MINOR.PATCH). They start at 3.0.0, because older installed versions compare them as text and would not notice a lower number.

## 2026-12-17 a
- **Opens without internet**, with your songs, after it has been opened online once. With a very weak signal it opens the saved copy after about 4 seconds.
- **Says when something breaks:** a banner with Reload and Copy details. The details stay on the device (Settings → Privacy).
- README corrected (it already promised offline use) and first automatic tests added.
