"""The note and lyric editors: every edit, undo and redo, saving, lyric lines and their timing, repeats. Made-up songs only.

Run from the repository folder:  python3 tests/test_editor.py   (needs: pip install playwright)
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from helpers import tab
from test_offline import ROOT, Site, check, failed, ready
from test_sharing import SONG, STATE

# the line as runs of one note: [note, from, to] in hundredths of a second (the test song has 100 points a second)
RUNS = """(() => { const out = []; S.tM.forEach((m, i) => { if (isNaN(m)) return; const r = Math.round(m * 100) / 100, l = out[out.length - 1];
  if (l && l[0] === r && l[2] === i) l[2] = i + 1; else out.push([r, i, i + 1]); }); return out; })()"""
LYR = "S.lyrics.map(l => [l.t, l.text])"


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []
        page = browser.new_context(viewport={"width": 1366, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        page.evaluate(SONG, ["Morning", 1])
        page.evaluate(SONG, ["Evening", 2])
        page.evaluate("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]')")
        ids = page.evaluate("libMeta().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")

        runs = lambda: page.evaluate(RUNS)
        lyr = lambda: page.evaluate(LYR)
        stored = lambda name: page.evaluate(STATE, name)
        status = lambda: page.inner_text("#status")
        off = lambda sel: page.evaluate("(s) => document.querySelector(s).disabled", sel)

        def press(*sels):
            for s in sels:
                page.evaluate("(s) => document.querySelector(s).click()", s)

        def select(a, b, m=None):
            page.evaluate("([a, b, m]) => { S.sel = { a, b, m }; updateSelInfo(); }", [a, b, m])

        def open_song(name):
            page.evaluate("(id) => openLibSong(id)", ids[name])

        def edit_mode(on):
            if page.evaluate("S.editMode") != on:
                page.evaluate("S.edSnap = null")  # no question about keeping the edits
                press("#editBtn")
                page.wait_for_timeout(100)

        open_song("Morning")
        page.wait_for_timeout(900)
        page.evaluate("S.beat = { bpm: 120, offset: 0, auto: false }; S.mkey = null; S.win = 8; draw()")
        start = runs()
        check("the test song", start == [[56, 100, 200], [57, 200, 400], [58, 400, 600], [59, 600, 800], [60, 800, 900]], str(start))

        # ---------- notes ----------
        edit_mode(True)
        check("nothing selected: the buttons wait", all(off(s) for s in ("#edFill", "#edUp", "#edDel", "#edUndo", "#edRedo")))
        select(1.5, 2.495)
        check("a selection is described", "0:01.5–0:02.5" in page.inner_text("#selInfo") and not off("#edFill"), page.inner_text("#selInfo"))
        steps = [start]
        for sel, want in (("#edFill", [[56, 100, 150], [57, 150, 400]] + start[2:]),
                          ("#edUp", [[56, 100, 150], [58, 150, 250], [57, 250, 400]] + start[2:]),
                          ("#edOctDown", [[56, 100, 150], [46, 150, 250], [57, 250, 400]] + start[2:]),
                          ("#edOctUp", [[56, 100, 150], [58, 150, 250], [57, 250, 400]] + start[2:]),
                          ("#edDown", [[56, 100, 150], [57, 150, 400]] + start[2:]),
                          ("#edDel", [[56, 100, 150], [57, 250, 400]] + start[2:])):
            press(sel)
            check(f"{sel[3:]} changes only the selection", runs() == want, str(runs()))
            steps.append(want)
        select(9.195, 9.505, 64)
        press("#edFill")
        steps.append(steps[-1] + [[64, 920, 951]])
        check("Fill on an empty spot takes the row of the selection", runs() == steps[-1], str(runs()))

        # ---------- undo and redo ----------
        back = []
        while not off("#edUndo"):
            press("#edUndo")
            back.append(runs())
        check("Undo goes back step by step to the start", back == steps[-2::-1], f"{len(back)} steps")
        forth = []
        while not off("#edRedo"):
            press("#edRedo")
            forth.append(runs())
        check("Redo goes forward again", forth == steps[1:], f"{len(forth)} steps")
        press("#edUndo", "#edUndo")
        select(6.5, 7)
        press("#edUp")
        check("a new edit ends Redo", off("#edRedo"))
        page.wait_for_timeout(900)
        check("edits are saved", stored("Morning")[0] == page.evaluate("[150, 300, 500, 700].map(i => S.tM[i])"))
        for _ in range(40):
            press("#edUp")
        check("Undo keeps the last 30 steps", page.evaluate("S.undo.length") == 30)
        press("#edReset")
        check("Reset selection", runs()[-2:] == start[-2:] or [59, 650, 701] in runs() or runs()[-2] == [59, 600, 800], str(runs()))
        select(0, 0)
        page.evaluate("S.sel = null; updateSelInfo()")
        press("#edReset")
        check("Reset to original asks for a second tap", page.evaluate("$('#edReset').textContent") == "Tap again to reset everything" and runs() != start)
        press("#edReset")
        check("then the whole line is back", runs() == start)

        # ---------- the keyboard ----------
        select(1.5, 2.495)
        page.keyboard.press("ArrowUp")
        page.keyboard.press("Shift+ArrowUp")
        check("↑ a semitone, Shift+↑ an octave", [70, 200, 250] in runs(), str(runs()))
        page.keyboard.press("Control+z")
        page.keyboard.press("Control+z")
        check("Ctrl+Z undoes", runs() == start)
        page.keyboard.press("Control+y")
        check("Ctrl+Y redoes", [58, 200, 250] in runs(), str(runs()))
        page.keyboard.press("Control+z")
        page.keyboard.press("Delete")
        check("Delete removes", runs()[0] == [56, 100, 150], str(runs()))
        page.keyboard.press("Control+z")
        page.keyboard.press("Escape")
        check("Esc clears the selection", page.evaluate("S.sel === null"))

        # ---------- moving, cutting, smoothing, aligning ----------
        press("#edShR")
        check("Line ▶ moves a quarter beat", runs() == [[m, a + 13, b + 13] for m, a, b in start], str(runs()))
        press("#edShL")
        check("◀ Line moves it back", runs() == start, str(runs()))
        select(2.0, 2.995)
        press("#edShR")
        check("with a selection only that part moves, and the selection with it", runs() == [[56, 100, 213], [57, 213, 400]] + start[2:]
              and abs(page.evaluate("S.sel.a") - 2.13) < 0.001, str(runs()))
        press("#edUndo")
        page.evaluate("S.sel = null; updateSelInfo()")
        page.evaluate("S.pos = 3")
        press("#edSplit")
        check("Cut strikes the note again at the playhead", [57, 200, 295] in runs() and [57, 300, 400] in runs(), str(runs()))
        press("#edSplit")
        check("Cut again joins", runs() == start)
        wobble = "S.tM = Float32Array.from(S.tM, (m, i) => i >= 240 && i < 260 ? m + 12 : m + 0.3 * Math.sin(i / 5)); targetEdited()"
        page.evaluate(wobble)
        press("#edSmooth")
        smooth = runs()
        check("Smooth: flat notes, octave slip gone", [m for m, a, b in smooth] == [56, 57, 58, 59, 60] and all(abs(a - x[1]) <= 13 for (m, a, b), x in zip(smooth, start)), str(smooth))
        page.evaluate("S.tM = new Float32Array(S.tM.length).fill(NaN); [[56, 104, 203], [57, 203, 405], [58, 405, 597]].forEach(([m, a, b]) => S.tM.fill(m, a, b)); targetEdited()")
        press("#edAlign")
        check("Align: every edge on the grid", runs() == [[56, 100, 200], [57, 200, 400], [58, 400, 600]], str(runs()))
        press("#edUndo")
        press("#edReset", "#edReset")

        # ---------- sensitivity ----------
        page.evaluate("""const x = S.guideBuf.getChannelData(0); for (let i = 0; i < 4 * 24000; i++) x[i] *= 0.02; S.gateLoud = null;
            $('#gateIn').value = 50; $('#gateIn').dispatchEvent(new Event('input'))""")
        page.wait_for_timeout(200)
        check("Sensitivity hides the quiet part", runs()[0][1] >= 395 and runs()[0][0] in (57, 58), str(runs()))
        n = page.evaluate("S.undo.length")
        page.evaluate("$('#gateIn').value = 100; $('#gateIn').dispatchEvent(new Event('input'))")
        page.wait_for_timeout(200)
        check("back at 100% everything is there, in one undo step", runs() == start and page.evaluate("S.undo.length") == n, str(runs()))

        # ---------- keep or cancel ----------
        page.evaluate("S.edSnap = null")
        edit_mode(False)
        edit_mode(True)
        select(1.5, 2.495)
        press("#edUp", "#editBtn")
        page.wait_for_selector("#dlgView:not([hidden])")
        page.locator("#dlgView").get_by_role("button", name="Cancel my edits", exact=True).click()
        page.wait_for_timeout(200)
        check("Cancel my edits: as it was when the editor opened", runs() == start and not page.evaluate("S.editMode"))

        # ---------- lyric lines ----------
        page.evaluate("$('#lyrPanel').open = true")
        text = lambda t: page.evaluate("(t) => { $('#lyrText').value = t; $('#lyrApply').click(); }", t)
        text("la la la\nnew line\nlu lu")
        check("edited lines keep their times, new ones wait", lyr() == [[1, "la la la"], [None, "new line"], [4, "lu lu"]], str(lyr()))
        check("says to check the timing", "1 line added" in page.evaluate("$('#lyrCheckNote').textContent"))
        press("#lyrTextUndo")
        check("the lines' own Undo", lyr() == [[1, "la la"], [4, "lu lu"]], str(lyr()))
        press("#lyrList .lyr-row:nth-child(2) button:nth-of-type(2)")
        later = lyr()[1][0]
        check("+ moves a line one grid step", 4 < later <= 4.5, str(later))
        press("#lyrList .lyr-row:nth-child(2) button:nth-of-type(1)")
        check("− moves it back", lyr()[1][0] == 4, str(lyr()))
        page.wait_for_timeout(700)
        check("lyrics are saved", stored("Morning")[1] == [[1, "la la"], [4, "lu lu"]])

        # ---------- tap to time ----------
        press("#lyrTap")
        page.wait_for_timeout(200)
        for t in (2, 6):
            page.evaluate("(t) => { S.pos = t; tapFollow(); S.tap.i = t === 2 ? 0 : 1; S.lyrBarKey = null; }", t) if page.evaluate("typeof tapFollow === 'function'") else page.evaluate("(t) => { S.pos = t; S.tap.i = t === 2 ? 0 : 1; }", t)
            page.keyboard.press("Space")
        check("Space places the lines at the playhead", lyr() == [[2, "la la"], [6, "lu lu"]], str(lyr()))
        page.keyboard.press("Control+z")
        page.keyboard.press("Control+z")
        check("Ctrl+Z takes the placements back", lyr() == [[1, "la la"], [4, "lu lu"]], str(lyr()))
        page.evaluate("S.edSnap = null")
        press("#lyrTap")
        page.wait_for_timeout(150)
        check("Stop timing", page.evaluate("S.tap === null"))

        # ---------- Undo of a moved line after the lines changed ----------
        page.evaluate("S.pos = 2; lyricToPlayhead()")
        check("a line moves to the playhead", lyr() == [[1, "la la"], [2, "lu lu"]], str(lyr()))
        text("intro\nla la\nlu lu")
        before = lyr()
        press("#edUndo")
        check("Undo never moves another line", lyr()[:2] == before[:2], f"{before} -> {lyr()}")
        text("la la\nlu lu")
        page.evaluate("S.lyrics[0].t = 1; S.lyrics[1].t = 4; lyrChanged()")
        page.wait_for_timeout(700)

        # ---------- another song right after an edit ----------
        open_song("Evening")
        page.wait_for_timeout(700)
        evening = stored("Evening")
        open_song("Morning")
        page.wait_for_timeout(700)
        was = stored("Morning")
        page.evaluate("""async (id) => { for (let i = 250; i < 350; i++) S.tM[i] += 5; targetEdited(); S.lyrics[0].t = 1.5; lyrChanged(); await openLibSong(id); }""", ids["Evening"])
        page.wait_for_timeout(1200)
        check("the edit is saved in its own song", stored("Morning") == [[was[0][0], was[0][1] + 5] + was[0][2:], [[1.5, "la la"], [4, "lu lu"]]], str(stored("Morning")))
        check("the other song is untouched", stored("Evening") == evening and page.evaluate("[150, 300, 500, 700].map(i => S.tM[i])") == evening[0], str(stored("Evening")))
        open_song("Morning")
        page.wait_for_timeout(300)
        page.evaluate("""async (id) => { for (let i = 250; i < 350; i++) S.tM[i] -= 5; targetEdited(); await openLibSong(id); }""", ids["Morning"])
        check("opened again right after an edit: the edit is there", page.evaluate("S.tM[300]") == was[0][1], str(page.evaluate("S.tM[300]")))
        page.wait_for_timeout(700)
        edit_mode(True)
        select(2.5, 3.5)
        press("#edUp", "#edUndo")
        open_song("Evening")
        page.wait_for_timeout(300)
        check("Redo does not bring in the line of the song before", off("#edRedo") and page.evaluate("(S.redo || []).length") == 0)
        page.evaluate("S.edSnap = null")
        edit_mode(False)
        open_song("Morning")
        page.wait_for_timeout(700)
        page.evaluate("""async () => { for (let i = 250; i < 350; i++) S.tM[i] += 2; targetEdited();
            Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'));
            delete document.hidden; await new Promise(r => setTimeout(r, 150)); }""")
        check("leaving the app right after an edit: it is saved at once", stored("Morning")[0][1] == was[0][1] + 2, str(stored("Morning")))
        page.evaluate("for (let i = 250; i < 350; i++) S.tM[i] -= 2; targetEdited()")
        page.wait_for_timeout(700)

        # ---------- changing songs with an editor open ----------
        def asked():
            page.wait_for_timeout(500)
            return not page.evaluate("$('#dlgView').hidden")

        def answer(name):
            page.locator("#dlgView").get_by_role("button", name=name, exact=True).click()
            page.wait_for_timeout(700)

        def choose(name):
            page.evaluate("(id) => void openLibSong(id)", ids[name])

        song = lambda: page.inner_text("#songName")
        open_editor = lambda: page.evaluate("S.editMode || !!S.tap")   # the Editor tab itself stays; what closes is the editing

        def edit_note():
            page.evaluate("S.edSnap = null; setTimeout(() => {}, 0)")
            if not page.evaluate("S.editMode"):
                press("#editBtn")
            select(2.5, 3.495)
            press("#edUp")

        open_song("Morning")
        page.wait_for_timeout(600)
        orig = stored("Morning")
        tab(page, "editor")
        press("#editBtn")
        choose("Evening")
        check("nothing edited: no question, the editor closes", not asked() and song() == "Evening" and not open_editor(), song())
        choose("Morning")
        page.wait_for_timeout(600)
        edit_note()
        choose("Evening")
        check("edited: choosing another song asks first", asked() and song() == "Morning" and "before changing songs" in page.inner_text("#dlgView"), page.inner_text("#dlgView")[:200])
        if asked():
            answer("Keep working")
            check("Keep working: the song and the editor stay", song() == "Morning" and page.evaluate("S.editMode"))
            choose("Evening")
            page.wait_for_timeout(200)
            answer("Cancel my edits")
            check("Cancel my edits: the other song opens, the first is as before", song() == "Evening" and not open_editor() and stored("Morning") == orig, str(stored("Morning")))
            choose("Morning")
            page.wait_for_timeout(600)
            edit_note()
            choose("Evening")
            page.wait_for_timeout(200)
            answer("Keep my edits")
            check("Keep my edits: saved, the other song opens, the editor is closed", song() == "Evening" and not open_editor() and stored("Morning")[0][1] == orig[0][1] + 1, str(stored("Morning")))
            choose("Morning")
            page.wait_for_timeout(600)
            edit_note()
            page.evaluate("void openWarmup()")
            check("the warm-up asks too", asked() and song() == "Morning")
            answer("Keep working")
            page.evaluate("""(id) => { S.loop.on = false; void pracStart([{ bm: { id: 'b1', uid: '', libId: id, name: 'x', a: 1, b: 2 }, s: { id, name: 'Evening' }, rep: 1 }], 'list'); }""", ids["Evening"])
            check("a practice playthrough waits for the answer", asked() and song() == "Morning" and page.evaluate("!S.prac"), song())
            answer("Keep working")
            check("Keep working: no playthrough", page.evaluate("!S.prac && S.editMode") and song() == "Morning")
            page.evaluate("void checkupStart(1, 3, 'x', false)")
            check("a check-up waits too", asked() and not page.evaluate("S.playing"))
            answer("Keep working")
            press("#edUndo", "#edUndo")
            page.evaluate("S.edSnap = null")
            press("#editBtn")   # ends the editing (nothing is left to send)
            page.wait_for_timeout(700)
            page.evaluate("for (let i = 250; i < 350; i++) S.tM[i] = " + str(orig[0][1]) + "; targetEdited()")
            page.wait_for_timeout(700)

        # ---------- the check-up report (it reads the same line and lyrics) ----------
        page.evaluate("""() => { S.pts = []; for (let i = 100; i < 900; i += 2) S.pts.push({ t: i / 100, m: S.tM[i] + (i >= 400 ? -0.9 : 0.05) });
            checkReport(0, 10, true); }""")
        report = page.evaluate("$('#anaBox').innerText")
        check("the check-up names the weak part and why", "0 of 1 section solid" in report and "A bit flat (about 58 cents low)" in report, report[:400])
        page.evaluate("$('#ckClose').click(); S.pts = []")
        check("and closes", page.evaluate("$('#result').hidden"))

        # ---------- lines placed by themselves ----------
        page.evaluate("S.beat = null; for (let i = 480; i < 560; i++) S.tM[i] = NaN; targetEdited(); S.lyrics = []; lyrChanged()")
        text("one\ntwo")
        check("new lyrics are placed on the sung phrases", [x[1] for x in lyr()] == ["one", "two"] and abs(lyr()[0][0] - 0.95) < 0.02 and abs(lyr()[1][0] - 5.55) < 0.02, str(lyr()))

        # ---------- repeats ----------
        page.evaluate("""S.undo = []; S.repSeen = null; S.tM = new Float32Array(1000).fill(NaN); for (const s of [100, 500]) { S.tM.fill(60, s, s + 100); S.tM.fill(62, s + 100, s + 200); }
            S.lyrics = [{ t: 1, text: 'ave' }, { t: 5, text: 'Ave!' }]; lyrChanged(); targetEdited()""")
        edit_mode(True)
        page.wait_for_timeout(700)
        select(1.5, 1.995)
        press("#edUp")
        page.wait_for_selector("#repOffer:not([hidden])", timeout=4000)
        check("the same change is offered for the repeat", "the repeat of “ave”" in page.inner_text("#repOffer"), page.inner_text("#repOffer"))
        press("#repOffer [data-go]")
        check("Apply copies it there", runs() == [[60, 100, 150], [61, 150, 200], [62, 200, 300], [60, 500, 550], [61, 550, 600], [62, 600, 700]], str(runs()))
        press("#edUndo")
        check("Undo takes only the copy back", [61, 150, 200] in runs() and [60, 500, 600] in runs(), str(runs()))
        page.evaluate("S.edSnap = null")
        edit_mode(False)

        # the Listen look (3.2.27, docs/STYLE.md): no frames on the Editor's buttons, the main step stays teal
        page.evaluate("['#pitchTools', '#lyrTools'].forEach(s => $(s).hidden = false); document.querySelectorAll('.ed-sec').forEach(d => d.open = true)")
        framed = page.evaluate("""[...document.querySelectorAll('#editBar button, #edFold button, #pitchTools button, #lyrPanel button, #lyrPanel .btn, #editBar .ed-grp')]
          .filter(b => b.offsetParent && parseFloat(getComputedStyle(b).borderTopWidth) > 0).map(b => b.id || b.className)""")
        check("the Editor's buttons have no frames", not framed, str(framed))
        teal = lambda: page.evaluate("getComputedStyle($('#lyrApply')).backgroundColor === getComputedStyle($('#play')).backgroundColor")
        page.evaluate("$('#lyrText').value = S.lyrics.map(l => l.text).join('\\n'); $('#lyrText').dispatchEvent(new Event('input'))")
        calm = teal()
        page.fill("#lyrText", page.input_value("#lyrText") + "\none more")
        check("Use these lines is teal only when the text has changed (3.2.55)", not calm and teal(), str([calm, teal(), page.evaluate("[$('#lyrApply').className, S.lyrics.length, $('#lyrText').value]")]))
        press("#lyrTextUndo")
        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
