# Part Coach: style (level 3)

How Part Coach looks, and why. The values live at the top of the styles in `index.html` (`:root`); this file says
what they are for. Behaviour and structure follow `mobile.md`; this is the part that is Part Coach's own (§13 there).
Written 20/12/2026 after the tabs redesign (3.2.0 to 3.2.14), from Tõnis's screenshots and sketches.

## Mood

A quiet practice room: the pitch graph is the stage, everything else steps back. Calm, dark-first (Tõnis uses dark
mode), no decoration that does not help singing.

## Colours

Dark and light: `js/theme.js` writes `data-theme` on `<html>` (Settings → Appearance, or the device; 3.12.0). Dark styles start with
`[data-theme="dark"]` inside `@media screen`, never with `prefers-color-scheme`, or they miss the setting.

| Token | For |
|---|---|
| `--accent` (teal) | Things that are on or are the main action: Play, a switch that is on, the current tab, the target line |
| `--accent-soft` | The same, quieter: a pressed note or key, the current tab's pill, the mic while it waits |
| `--soft` | The fill of a button that is off: the text colour at 8 %, so it works in light and dark |
| `--warm` (orange) | The playhead, the loop, Muted: things about time and attention |
| `--good` `--near` `--off` | Scores only (Practise): on pitch, close, off. Never on their own: always with a number or word |
| `--muted` | Secondary text, switches that are off, the status line, the time |
| `--veil` | The grey over the song outside an open take (graph and song map, 3.2.30) |

## Type

- **Bricolage Grotesque** for the app name and the lyrics bar (the words you sing are the biggest text).
- **IBM Plex Sans** for everything else; **IBM Plex Mono** for numbers that change (notes, the time, scores), so
  they do not jump sideways.
- Small text 12 px or more; the app name is small (15 px), the song name 17 px: the header is one row.

## Buttons (since 3.2.10, "lighter", after the Claude app)

- **No frames.** A button is a soft fill (`--soft`) or nothing; on means solid teal. Frames make buttons look
  bigger and busier than they are.
- **Two heights** (`--h-main` 48, `--h-btn` 40, see `mobile.md` §2): the play row and the tabs are
  48; every other button is 40, tapped on 44. **On the graph** they are smaller (`--h-ov` 34, also tapped on 44,
  3.2.25), so they hide fewer notes.
- **Rounded rectangles** where a button is a single picture (the play row, the mic, the buttons on the graph), with a
  big corner (`--r-pic` 14, Play `--r-big` 18; Tõnis's wish 21/12/2026: no circles); **pills**
  for words; a 12 px corner for groups (the header's two buttons).
- **One big button:** Play is 56 and teal. Nothing else on the main screen is that size.
- **Practise** has the same look (3.2.24): the buttons in Your recordings and the running bars; the main step stays teal.
- **The Editor** too (3.2.27): every button there; the note buttons keep their small groups, each one soft block (12 px corner, no frame, no lines between), like the header's group.
- **On the graph,** buttons are see-through (`--ov-bg`: 55 % surface when off, since 3.2.25; 72 % teal when on), so the notes show through.
- **Pictures, not words, on the graph:** Voice (a singing person), Backing (music notes), Tone (a tuning fork),
  Click (a metronome). Each has its name as `aria-label` and in the tooltip.

## The main screen, top to bottom

1. Header, one row: Part Coach and the version, the song name; mute and Settings as one group, and with admin rights a teal shield for Admin (3.4.0): teal, because it says something is on.
2. One card: the lyrics bar (always one line; a long line comes in parts; a see-through teal sheet symbol in its
   top right corner, and a tap anywhere on it opens the lyrics sheet), the graph (takes the room that is left; on it, top right: the readout box with note and your pitch; lower right,
   near the thumb: the mic, the speed under it, the sound switches under them, 3.2.39), the song map, the status line with the time.
3. The dock: the play row above the tabs (Songs with the number of songs, 3.2.49; Listen, Practise, Editor), with a thin line between them; Bookmarks is the
   play row's last button (3.2.39). In Practise
   Play records (a red dot on it while the microphone is on; a square while it records, 3.2.33), and the play row has ⋯,
   a small menu with Warm-up, Check-up, Intervals (3.12.7) and Key (3.2.25, 3.2.26). The row's order: Previous, Play, Next, Start over, then the tab's own
   button (Repeat song in Listen, ⋯ in Practise), Bookmarks; in the Editor its two tools take those last two places (3.14.0). So the shared ones never move between tabs (3.5.2).

The sound switches (Voice, Backing, Tone, Click) sit at the graph's bottom right in every tab. Practise has
no panel under the graph, so its graph is as high as Listen's; there are no live scores (an open take shows them under it, 3.2.31).

A finger on the keys hides the key, so its note stands large in a teal label above the finger, right of the keys, while it is held (3.2.44).

The graph's buttons are the same in Listen, Practise and Editor (3.2.28): the readout top right; the mic, the speed under it and the sound switches at the lower right, where the thumb is (3.2.39). Bookmarks is in the play row (in Listen and Practise). The key is not on the graph; it is in Practise's ⋯ menu.
There is no pitch-line switch any more: your line shows when the song stops, only a dot while it plays. Listen keeps the graph clean.
Zoomed out, the beat lines thin out to bar lines (`lineEvery()` in `js/beat.js`), so the graph never looks busy.

## A phone held sideways (3.10.0)

Notes fall onto a piano. The graph is the stage (`css/fall.css`); the bars of the upright page are turned: at the
right edge the tabs over the whole height (56 px, Songs lowest), beside them the play buttons (44, Play 48 and teal) in the
upright order from the bottom up: Previous, Play, Next, Start over, Repeat song or ⋯, Bookmarks. The header is turned too, at the left edge
(40 px): Settings, mute and full screen (3.16.0) on top, the title below them reading upwards. The line above the graph is for the lyrics, with the time at its end. The song map stands upright right of the graph.
The graph's own buttons are where they are upright: readout top right, the rest lower right, above the keys. Only a warning takes a line
below the keys; everyday messages and Admin wait until the phone is upright (3.11.2). Nothing scrolls. The piano has the colours of the upright keys (`--key-white`, `--key-black` …, 3.10.1), so it is dark in dark mode; the
keys are never so wide that they look like blocks: about 22 px for a white one, and a song with few notes gets more keys around them (3.12.5). The
target's key is teal with a teal edge, your voice in its grade colour, a pressed key a stronger teal. The orange playhead is the line where the notes touch the keys.
The dot of your voice is on the keys, half way down the black ones (3.12.6), so the line stays clear for the notes.

**The Editor sideways (3.13.0):** the same stage, the orange line on the keys as everywhere (3.14.0, Tõnis's wish). The note tools are turned with the
notes, arrows too: pitch in a row above the keys (low left, high right), the rest at the left edge, the lyric labels at the right edge. At the
left, ▲ Line, ▼ Line and Cut stand in one column, as they always work; Fill, Remove and ✕ come beside them with a selection (3.13.1), so no button
moves. The middle, where most notes are, stays free.

**The keys are a tool (3.14.0, everywhere since 3.15.0):** without a selection a key changes the whole note on the orange line. So while editing nothing may
cover the keys or move them: the question about repeats lies on the graph (sideways under Undo, else in the half where the changed note is not), the
bar of a review below the keys.

## An open take (3.2.29 to 3.2.34)

Only what looking at it needs: Play (it listens), Start over (to the take's start), Voice and Backing on the graph, and
the take bar with Close take. Everything else that belongs to singing the song steps aside (`body.studying`). The song
outside the take is greyed out (`--veil`). Under it in Your recordings, one summary (3.2.35): a Pitch line and a Timing
line, each with its % (mono), a grade colour on the left edge (`--good`, `--near`, `--off`) and plain words; By section
only when there is more than one.

A practice session (3.2.47) is one entry: the same two lines for all repeats together, then a line per bookmark with its first → last
repeat in mono, the word and grade colour of the last one, and Listen (its last repeat, on the graph).

## Windows (3.9.0)

Every window has the look of the main tabs (`css/windows.css`): no frames, a title in Bricolage Grotesque (20 px) with one soft ✕, soft
fields and buttons, a setting on one line (name left, control right). The buttons that end it share the last row, 48 high with the big
corner; the main one is teal. A new window gets this by itself when it uses `dlg()`; only its own content needs styles.
The full-screen piano follows the same rules in `css/piano.css`. The sustain pedal is only there, not in the small key window.

## Practise bookmarks (3.2.48)

The window follows the main tabs: soft fills, no frames; a setting is one line (name left, control right); a song is one line
(tick box, name, how many, ▸). One ✕ on top, one big Start below with the total above it. A model for the other windows.

## The warm-up window (3.5.0)

Same look as Practise bookmarks: one ✕, the voice type on one line, then one row per warm-up (name, its notes below, minutes right).
A tap on a row opens it, so there is no Start button.

## Songs and Settings (3.2.51, 3.2.52)

No boxes: headings in Bricolage Grotesque and space keep things apart, thin lines only between rows of one list. A song is one
line; what is needed now and then sits behind ⋯. Nothing is teal but the open song and a switch that is on.

## The Editor (3.2.55)

The two tools are the last two buttons of the play row (3.14.0, Tõnis's wish), where Listen has Repeat song and Bookmarks, so the graph is as
high as in Listen. A picture with a short word on a phone (Notes, Lyrics), the full name on a laptop (Edit target line, Time lyrics); they never move, and
each turns into its own way out (Done, Stop), solid teal. Below the status line: the tip and Sounds off for members.
Everything else is a list of folds without boxes: Pitch line, Beat grid, Lyrics editor. In a fold, settings are one line (name
left, control right) and actions stand in two equal columns; a long name takes the whole row, it never wraps.

**Edit target line on a phone (3.6.0):** the graph is the screen. The header and the lyrics bar step aside; the note tools float on the
graph in the see-through look (`--h-ov`, a little lighter than the graph so the edge shows in dark mode): Undo and Redo
under the lyric labels, pitch at the right edge, the rest at the bottom. A tool that needs a selection shows only with one. On a laptop
the tools stay in rows under the graph.

## The new-song wizard (3.8.0)

The whole screen for one step: a strip of nine steps, a title, one or two sentences, the graph when the step needs it, and only that
step's controls. Back, Skip and Next stand where the tabs are. **One teal button** (besides Play): the step's own action until it is done, then Next.
On a laptop everything fits without scrolling, with Play between Back and Next; on a phone the graph comes first and the strip is a row of bars.

## The lyrics sheet (3.2.20, a calm view)

Only what reading and listening need: Show all shapes, A− A+ and Close on top; Voice, a big Play and Bookmark at the
bottom. The column headers are the switches for the columns (a hidden one is a thin strip with
its name sideways); section names run sideways in a narrow first column. The lyrics take the whole width.
The buttons are small and quiet (3.11.4): muted, no fill, soft teal when on; only Play is solid (44). Tapped on 44.
On a phone held sideways (3.11.0) they take the whole height instead: the two bars become columns, looks on the left (shapes as a
picture only, A− A+), Close, Bookmarks, Voice and Play on the right.

## Words

The glossary is in `CLAUDE.md` (*moderator*, *member*, *approver*, *part*, *backing*, *share file*, *suggestion*).
Buttons say what happens; short, plain B1 English. No game words (stars, points).
