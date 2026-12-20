# Plan: three tabs (Listen · Practise · Editor)

Agreed with Tõnis on 20/12/2026. Not built yet. It replaces today's one long page; there is **no setting to keep the
old page** (his choice: it would only make things more complicated). It goes to everyone at once as **3.2.0**.

Why: Tõnis uses the app in three ways: listening to playthroughs, practising, and editing or marking up. Each tab
shows the controls for one of them, so the page is shorter and calmer.

## The screen

- **Always visible:** the top bar, the readout (target note, you, key), the pitch graph with the song map, Play /
  previous / next, the time, the status line. **Loop and speed** sit on the graph and work in every tab.
- **Top bar:** two small icon buttons, **Songs** (library) and **Settings**. Each opens a full screen over any tab.
  The fold-out panels at the bottom of today's page go away.
- **Tab bar:** fixed at the bottom of the screen, on the phone and on the laptop (one layout). Keys `1` `2` `3`.
- **Starts in Listen** on a new phone; afterwards the phone remembers the last tab (new key `pc-mode`).

## What each tab holds

| Listen | Practise | Editor |
|---|---|---|
| Voice, Backing, Tone, Click | Microphone (large button) | A choice of tools; nothing starts until one is picked |
| Repeat song, playlist | Warm-up, Check-up | Edit target line, Time lyrics, Lyrics editor |
| **Jump to** (song sections), by the time | Practise bookmarks…, Practise this song's bookmarks | ⚑ Sounds off |
| **Bookmark ribbon:** Bookmark from here / this loop, the song's bookmarks (jump, loop, rename) | REC and Your recordings | Suggest my edits |
| Lyrics sheet | The result after a run | Moderator only: set-up guide, beat grid, Admin |

## The graph per tab

The same graph, different layers:
- **Listen:** no "your line", no scores; the lyrics stand out.
- **Practise:** your line and the scores (as today).
- **Editor:** the beat grid and note handles while a tool is open.

## Rules

1. **Listen turns the microphone off.** Back in Practise it stays off; the mic button is highlighted as the next step
   (it does not turn itself on).
2. **Something running that needs the mic** (check-up, warm-up, recording, bookmark playthrough with mic): switching to
   Listen first asks "Stop the check-up and go to Listen?" with **Stop and go to Listen** / **Stay**.
3. **Leaving the Editor tab closes an open editor**, as closing the pencil does today (`leaveEditor()`, which can say
   no during a review). Edits are already saved; Suggest my edits waits in the Editor tab.
4. **Switching tabs never** stops the song, changes the song, clears the loop or changes the speed.
5. **Empty states say what to do** (how-i-build §3b): Practise with the mic off: "Turn on the microphone to see your
   line." Editor for a member: "Heard a wrong note? Pick Edit target line."
6. The tab names show their key in the tooltip and in the `?` list.

## Steps (about three sessions)

1. **Groundwork:** `js/ui/modes.js` (current tab, the tab bar, keys 1–3, rules 1–4); each control gets the tab it
   belongs to (`data-tab="listen"`, CSS hides the others); Songs and Settings as full screens from the top bar.
   New test `tests/test_modes.py`: each tab shows its controls; switching keeps song, loop and speed; Listen turns
   the mic off and asks during a check-up; leaving Editor closes the editor; keys 1–3.
2. **Moving things in:** the Practise items, Jump to by the time, the tidied bookmark menu, the Editor's tool choice,
   the graph layers per tab, the empty-state lines.
3. **Release 3.2.0:** README (new layout, keys 1–3), a one-time note "New: Listen, Practise and Editor at the bottom.",
   screenshots of each tab on a phone size, first-visit check in a private window (how-i-build §7).

## Still open (decide while building)

- Where the lyrics sheet button sits in Practise too (it is used while singing).
- The icons for Songs and Settings, and whether the tab bar shows icons with the words.
- What "Bookmark this loop" does in Practise, where loops are made most (probably also a ribbon there, without the list).
