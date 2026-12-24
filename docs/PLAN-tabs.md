# Plan: the tabs, what is still open

Agreed with Tõnis on 20/12/2026: the app is used in three ways (listening, practising, editing), so each tab shows the
controls for one of them. No setting to keep the old single page (his choice). Built and live since 3.2.0; **Songs** became
the first tab in 3.2.49. How the screen looks now: `docs/STYLE.md`. The full first plan is in the git history
(before 24/12/2026).

## Open steps

2. **Moving things in:** Jump to by the time, the tidied bookmark menu, the graph layers per tab, the empty-state lines.
   (Done: the Editor's tool choice, in the play row since 3.14.0.) Check first what later versions already did.
3. **Release note:** a one-time note about the tabs at the bottom, screenshots of each tab on a phone size for the README,
   first-visit check in a private window (how-i-build §7).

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
