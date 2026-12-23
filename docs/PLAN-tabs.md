# Plan: three tabs (Listen · Practise · Editor)

> Since 3.2.49 there are four tabs: **Songs** is the first one (a screen above the tabs, not a mode; `js/ui/modes.js`).
> Since 3.14.0 the Editor's two tools are in the play row, in the place of Repeat song and Bookmarks (`docs/STYLE.md`).
> The plan below is from before that.

Agreed with Tõnis on 20/12/2026 (changed the same day: mic, lyrics sheet and bookmarks also in Practise). It replaces today's one long page; there is **no setting to keep the
old page** (his choice: it would only make things more complicated). **Step 1 is built and live on `main` as 3.2.0** (20/12/2026): nobody was using the app at the time, so the tabs went out before steps 2 and 3. Steps 2 and 3 come as 3.2.x.

Why: Tõnis uses the app in three ways: listening to playthroughs, practising, and editing or marking up. Each tab
shows the controls for one of them, so the page is shorter and calmer.

## Changed while building (3.2.1 to 3.2.14, 20/12/2026, Tõnis's wishes from his phone)

- Play, previous, next, Repeat song and start over sit in a bar just above the tabs (rounded rectangles since 3.2.17, Play bigger); the graph
  takes the room the rest of the tab leaves (`laneH()` in `js/ui/graph.js`).
- The readout sits on the graph (3.2.17): note and your pitch in the top row, left of the corner buttons; the mic under them, the key beside it (not in Listen); the scores in the Practise panel.
- **Speed and the pitch-line switch are only in Practise and Editor** (not in every tab, as first planned); S and L do nothing in Listen. (3.2.26: the pitch-line switch and L are gone; the speed sits under the mic, Key and Warm-up/Check-up are in Practise's ⋯ menu.)
- Voice, Backing, Tone and Click are picture buttons on the graph (Listen); the time sits beside the status line.
- "Expand for info" became **Settings → Help**. Lyric labels show on the graph only while editing or timing.
- Two button heights: 48 for the main rows, 40 for the rest; buttons have no frames (soft fill), see the CHANGELOG.

## The screen

- **Always visible:** the top bar, the readout (target note, you with the **microphone button**, key), the pitch
  graph with the song map, Play / previous / next, the time, the status line. **Loop and speed** sit on the graph and
  work in every tab.
- **Top bar:** two small icon buttons, **Songs** (library) and **Settings**. Each opens a full screen over any tab.
  The fold-out panels at the bottom of today's page go away. **Admin sits at the bottom of Settings** (decided 20/12/2026);
  Songs also holds today's Song panel (Add songs, Load backing; since 3.2.16 opening a song is only in the song list).
- **Tab bar:** fixed at the bottom of the screen, on the phone and on the laptop (one layout). Keys `1` `2` `3`.
- **Starts in Listen** on a new phone; afterwards the phone remembers the last tab (new key `pc-mode`).

## What each tab holds

| Listen | Practise | Editor |
|---|---|---|
| Voice, Backing, Tone, Click | Microphone highlighted while it is off | A choice of tools; nothing starts until one is picked |
| Repeat song, playlist | Warm-up, Check-up | Edit target line, Time lyrics, Lyrics editor |
| **Jump to** (song sections), by the time | Practise bookmarks…, Practise this song's bookmarks | ⚑ Sounds off |
| **Bookmark ribbon:** Bookmark from here / this loop, the song's bookmarks (jump, loop, rename) | **Bookmark ribbon** too (Bookmark this loop, the list), and REC with Your recordings | Suggest my edits |
| Lyrics sheet | Lyrics sheet, the result after a run | Moderator only: set-up guide, beat grid, Admin |

## The graph per tab

The same graph, different layers:
- **Listen:** with the mic on, your line is drawn live (active listening: sing a note back and see if it was right),
  but **no scores, no colours on the lyrics sheet, nothing recorded**. The lyrics stand out.
- **Practise:** your line and the scores (as today).
- **Editor:** the beat grid and note handles while a tool is open.

## Rules

1. **Switching tabs never touches the microphone.** Listen is for active listening (your line, no judging);
   Practise is deliberate practice (scores, check-up, recordings). In Practise the mic button is highlighted while it
   is off (how-i-build §3b), it never turns on by itself.
   Changed in 3.2.41 (Tõnis's wish): opening Practise with the mic off asks to turn it on; it still never turns on
   without a yes, and saying no keeps the tab you were in.
2. **Something running keeps running** (check-up, warm-up, recording, a bookmark playthrough): its bar stays visible
   in every tab until it ends or is stopped there.
3. **Leaving the Editor tab closes an open editor**, as closing the pencil does today (`leaveEditor()`, which can say
   no during a review). Edits are already saved; Suggest my edits waits in the Editor tab.
4. **Switching tabs never** stops the song, changes the song, clears the loop or changes the speed.
5. **Empty states say what to do** (how-i-build §3b): Practise with the mic off: "Turn on the microphone to see your
   line." Editor for a member: "Heard a wrong note? Pick Edit target line."
6. The tab names show their key in the tooltip and in the `?` list.

## Steps (about three sessions)

1. **Groundwork (done, 3.2.0):** `js/ui/modes.js` (current tab, the tab bar, keys 1–3, rules 1–4); each control gets the tab it
   belongs to (`data-tab="listen"`, CSS hides the others); Songs and Settings as full screens from the top bar.
   New test `tests/test_modes.py`: each tab shows its controls; switching keeps song, loop, speed and the mic; a
   running check-up goes on in Listen; Listen draws your line without scores; leaving Editor closes the editor; keys 1–3.
2. **Moving things in:** the Practise items, Jump to by the time, the tidied bookmark menu, the Editor's tool choice,
   the graph layers per tab, the empty-state lines.
3. **Release note (a 3.2.x version, since 3.2.0 went live with step 1):** a one-time note "New: Listen, Practise and Editor at the bottom.",
   screenshots of each tab on a phone size for the README (the README text and keys 1–3 came with step 1), first-visit check in a private window (how-i-build §7).

## Still open (decide while building)

- (Decided 20/12/2026: the tab bar shows an icon and a word per tab: headphones, microphone, pencil; Songs is a list icon and Settings a gear.)
