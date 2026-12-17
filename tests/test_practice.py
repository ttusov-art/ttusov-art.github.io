"""Bookmarks and practising them: making, opening, renaming and deleting, the Jump menu, practice lists, and the playthrough.

Run from the repository folder:  python3 tests/test_practice.py   (needs: pip install playwright)
Made-up songs only: Morning and Evening are in Tenor, Elsewhere is in Alto 1.
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.part = 'Tenor'; S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")
        for k, name in enumerate(("Morning", "Evening", "Elsewhere")):
            js(SONG, [name, 2 * k])
        js("""async () => { for (const x of await libList()) { const s = await libGet(x.id); s.uid = 'u-' + s.name; if (s.name === 'Elsewhere') s.part = 'Alto 1';
              s.lyrics = [{ t: 1, text: 'First line' }, { t: 6, text: 'Second line that is rather long to read' }, { t: 12, text: 'Third line' }, { t: 40, text: 'Last line' }]; await libPutRaw(s); }
              S.parts = ['Tenor', 'Alto 1']; await libMeta(); }""")
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        status = lambda: page.inner_text("#status")
        seen = lambda sel: js("(s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; }", sel)
        song = lambda: page.inner_text("#songName")
        loop = lambda: js("[S.loop.a, S.loop.b, S.loop.on]")
        marks = lambda: js("JSON.parse(localStorage.getItem('pc-bookmarks') || '[]')")
        lists = lambda: js("JSON.parse(localStorage.getItem('pc-prac-lists') || '[]')")
        info = lambda: page.inner_text("#pracInfo")
        badge = lambda: js("$('#bmCount').hidden ? '' : $('#bmCount').textContent")
        menu = lambda m="#secMenu": js("(m) => [...document.querySelectorAll(m + ' > button, ' + m + ' .pm-bm, ' + m + ' .pm-empty')].map(b => [...b.querySelectorAll('span')].map(s => s.textContent).join(' | ') || b.textContent)", m)

        def press(sel):
            js("(s) => document.querySelector(s).click()", sel)

        def say(name):
            js("(n) => [...document.querySelectorAll('#dlgBtns button')].find(b => b.textContent === n).click()", name)
            wait(120)

        def open_song(name):
            js("(id) => openLibSong(id)", ids[name])
            js("S.beat = { bpm: 120, offset: 0, bar: 0, bpb: 4, auto: false }; S.mkey = { tonic: 0, mode: 'major', auto: false }; S.pdelay = 0")
            wait(150)

        def pick(text, m="#secMenu"):
            js("([m, t]) => [...document.querySelectorAll(m + ' button')].find(b => b.textContent.includes(t)).click()", [m, text])
            wait(120)

        def set_marks(*rows):
            js("(l) => localStorage.setItem('pc-bookmarks', JSON.stringify(l))", [dict(zip(("id", "song", "name", "a", "b"), r), uid="u-" + r[1], libId=ids[r[1]], win=8, created=1) for r in rows])

        # ---------- making one ----------
        open_song("Morning")
        press("#secBtn")
        check("the menu without bookmarks says how", any("No bookmarks in this song yet" in x for x in menu()) and "☆ Bookmark from here | 0:00" in menu(), str(menu()))
        press("#secBtn")
        check("the button closes it again", not seen("#secMenu"))
        js("seek(5.9)")
        press("#secBtn")
        pick("Bookmark from here")
        check("the name is proposed from the lyrics, and selected", page.input_value("#bmNameIn") == "Second line that is rathe…" and js("$('#bmNameIn').selectionEnd") == 26, page.input_value("#bmNameIn"))
        page.keyboard.press("Enter")
        wait(150)
        b = marks()[0]
        check("a bookmark without a loop ends with its phrase", [b["a"], b["b"], b["pe"], b["uid"], b["song"]] == [5.9, None, 12, "u-Morning", "Morning"] and "★ Bookmarked" in status(), str(b))
        js("S.loop.a = 12; S.loop.b = 14.5; S.loop.on = true; seek(12)")
        press("#secBtn")
        check("with a loop it offers the loop", "☆ Bookmark this loop | 0:12–0:14" in menu(), str(menu()))
        pick("Bookmark this loop")
        page.fill("#bmNameIn", "Hard <spot>")
        say("Save bookmark")
        check("the loop is kept, with its own name", [marks()[1]["a"], marks()[1]["b"], marks()[1]["name"]] == [12, 14.5, "Hard <spot>"] and badge() == "2", f"{marks()[1]} {badge()}")
        js("$('#secBtn').click()")
        pick("Bookmark this loop")
        say("Cancel")
        check("Cancel makes none", len(marks()) == 2 and status() == "No bookmark made.")

        # ---------- the menu ----------
        js("S.loop.a = S.loop.b = null; S.loop.on = false; $('#loopOn').checked = false; seek(13)")
        press("#secBtn")
        m = menu()
        check("the menu: practise, both bookmarks in order, the sections folded", m[-5:] == ["▶ Practise bookmarks… | Tenor", "▶ Practise this song’s bookmarks | 2", "★ Second line that is rathe… | 0:05", "★ Hard <spot> | 0:12–0:14", "▸ Sections of the song | 4"], str(m))
        pick("Sections of the song")
        check("unfolded, the place you are at is marked", "Third line | 0:12" in menu() and js("$('#secMenu .cur').textContent") == "Third line0:12", str(menu()))
        pick("Last line")
        check("a section jumps there", js("S.pos") == 39.7 and not seen("#secMenu") and status() == "Jumped to Last line.", f"{js('S.pos')} {status()}")
        press("#secBtn")
        page.mouse.click(600, 880)
        check("a tap elsewhere closes the menu", not seen("#secMenu"))

        # ---------- opening, renaming, deleting ----------
        js("S.win = 8")
        press("#secBtn")
        pick("★ Hard")
        check("opening one: its loop, at its start", loop() == [12, 14.5, True] and js("S.pos") == 12 and status().startswith("★ Hard <spot> (0:12–0:14)"), f"{loop()} {status()}")
        open_song("Evening")
        check("the number belongs to the open song", badge() == "")
        press("#guidePick")
        wait(200)
        check("Choose song lists the bookmarks of this part", any("★ Morning · Hard <spot>" in x for x in menu("#guideMenu")), str(menu("#guideMenu"))[:600])
        pick("★ Morning · Hard", "#guideMenu")
        page.wait_for_function("$('#songName').textContent === 'Morning' && S.loop.a === 12", timeout=8000)
        check("it opens the other song", song() == "Morning" and loop() == [12, 14.5, True])
        press("#secBtn")
        js("document.querySelectorAll('#secMenu .pm-bm-ed')[1].click()")
        wait(100)
        page.fill("#bmNameIn", "Hard part")
        say("Save name")
        check("renamed, and back in the menu", marks()[1]["name"] == "Hard part" and seen("#secMenu") and "★ Hard part | 0:12–0:14" in menu(), str(menu()))
        js("document.querySelectorAll('#secMenu .pm-bm-ed')[0].click()")
        wait(100)
        say("Delete bookmark")
        check("deleted", [x["name"] for x in marks()] == ["Hard part"] and badge() == "1" and status() == "Bookmark deleted.")
        press("#secBtn")

        # ---------- practice lists ----------
        set_marks(("a", "Morning", "One", 2, 3), ("b", "Morning", "Two", 12, 13), ("c", "Evening", "Three", 5, 6), ("d", "Elsewhere", "Four", 5, 6))
        js("() => { const l = JSON.parse(localStorage.getItem('pc-bookmarks')); l.push({ id: 'e', uid: 'u-Evening', libId: 0, song: 'Evening', name: 'Old', a: 12, b: null }); localStorage.setItem('pc-bookmarks', JSON.stringify(l)); }")
        press("#secBtn")
        pick("Practise bookmarks…")
        page.wait_for_selector("#prList .pr-song")
        songs = lambda: js("[...document.querySelectorAll('#prList .pr-song')].map(h => h.querySelector('.pr-nm').textContent + ' | ' + h.querySelector('.pr-cnt').textContent + ' | ' + h.querySelector('.pr-selall').textContent)")
        rows = lambda: js("[...document.querySelectorAll('#prList .pr-item')].map(r => [...r.querySelectorAll('label span')].map(s => s.textContent).join(' | ') + (r.querySelector('input').checked ? ' | ' + r.querySelector('.pr-rep b').textContent : ''))")
        total = lambda: page.inner_text("#prTotal")
        check("the songs of this part, the open one unfolded", songs() == ["Evening | 2 bookmarks | Select all", "Morning | 2 bookmarks | Select all"] and rows() == ["★ One | 1 s", "★ Two | 1 s"], f"{songs()} {rows()}")
        check("an old bookmark learned where its phrase ends", marks()[4].get("pe") == 40, str(marks()[4]))
        check("nothing ticked: Start waits", js("$('#dlgBtns button.primary').disabled") and "Tick the bookmarks" in total())
        js("document.querySelectorAll('#prList .pr-item input')[0].click()")
        js("document.querySelectorAll('#prList .pr-selall')[0].click()")
        check("ticked one by one and by song", rows() == ["★ One | 1 s | 3×", "★ Two | 1 s"] and songs()[0] == "Evening | 2 of 2 | Clear", f"{songs()} {rows()}")
        js("document.querySelectorAll('#prList .pr-fold')[0].click()")
        check("unfolded: the phrase bookmark says so", "★ Old | 28 s phrase | 3×" in rows(), str(rows()))
        js("document.querySelectorAll('#prList .pr-item')[0].querySelectorAll('.pr-rep button')[1].click()")
        press("#prDefDn")
        check("repeats: for all, and more for one", rows()[0] == "★ Three | 1 s | 4×" and rows()[1].endswith("2×") and page.inner_text("#prDef") == "2×", str(rows()))
        check("the total counts bookmarks and loops", "3 bookmarks, 8 loops · about" in total(), total())
        page.select_option("#prGap", "0")
        press("#prNew")
        page.fill("#prName", "Short")
        press("#prRenOk")
        check("a new list", [x["name"] for x in lists()] == ["My practice", "Short"] and js("$('#prSel').selectedOptions[0].textContent") == "Short" and lists()[1]["items"] == [] and not js("$('#prDel').hidden"), str(lists()))
        press("#prAllOn")
        check("Select all", len(lists()[1]["items"]) == 4 and lists()[1]["gap"] == 0)
        press("#prAllOff")
        check("Clear", lists()[1]["items"] == [])
        press("#prDel")
        check("deleting a list goes back to the other", [x["name"] for x in lists()] == ["My practice"] and js("$('#prSel').selectedOptions[0].textContent") == "My practice" and js("$('#prDel').hidden"))
        say("Close")

        # ---------- the playthrough ----------
        js("() => { const l = JSON.parse(localStorage.getItem('pc-prac-lists')); l[0].def = 2; l[0].gap = 2; l[0].items = [{ id: 'a', rep: null }, { id: 'c', rep: 1 }, { id: 'b', rep: 1 }]; localStorage.setItem('pc-prac-lists', JSON.stringify(l)); }")
        press("#secBtn")
        pick("Practise bookmarks…")
        page.wait_for_selector("#prList .pr-song")
        say("▶ Start")
        page.wait_for_function("S.playing && S.prac")
        check("it starts with the first", song() == "Morning" and loop() == [2, 3, True] and info().startswith("Practising 1 of 3: Morning · ★ One · repeat 1 of 2 · about") and seen("#pracBar") and js("$('#pracPrev').disabled"), info())
        page.wait_for_function("S.prac && S.prac.k === 1", timeout=5000)
        check("the second repeat", "repeat 2 of 2" in info(), info())
        page.wait_for_function("document.querySelector('#pracInfo').textContent.startsWith('Breathe')", timeout=5000)
        check("a pause with what comes next", "next: ★ Three in 2 s" in info() and not js("S.playing"), info())
        page.wait_for_function("S.playing && S.prac.i === 1", timeout=8000)
        check("on in the other song", song() == "Evening" and loop() == [5, 6, True] and "Practising 2 of 3: Evening" in info(), info())
        press("#pracPrev")
        page.wait_for_function("S.playing && S.prac.i === 0 && !S.prac.busy", timeout=8000)
        check("back to the one before", song() == "Morning" and loop() == [2, 3, True])
        js("S.loop.b = 3.5")
        js("(async () => (await import('/js/ui/loop.js')).updateLoopUI())()")
        check("a changed loop is offered to the bookmark", seen("#pracSave") and "Loop changed to 0:02–0:03 (was 0:02–0:03)" in page.inner_text("#pracSaveT") and page.inner_text("#pracSaveYes") == "Save to ★ One", page.inner_text("#pracSaveT"))
        press("#pracSaveYes")
        check("saved", marks()[0]["b"] == 3.5 and not seen("#pracSave"), str(marks()[0]))
        press("#pracNext")
        page.wait_for_function("S.playing && S.prac.i === 1 && !S.prac.busy", timeout=8000)
        press("#pracStop")
        check("Stop practice", not js("S.prac") and not js("S.playing") and not seen("#pracBar") and status() == "Practice stopped.", status())
        press("#secBtn")
        pick("Practise bookmarks…")
        page.wait_for_selector("#prResume")
        check("next time it offers to continue", "Last time you stopped at bookmark 2 of 3." in page.inner_text("#prResume"))
        press("#prResumeGo")
        page.wait_for_function("S.playing && S.prac && S.prac.i === 1", timeout=8000)
        press("#pracNext")
        page.wait_for_function("S.playing && S.prac.i === 2 && !S.prac.busy", timeout=8000)
        check("the last one: Next becomes Finish", page.inner_text("#pracNext") == "Finish ⏭")
        page.wait_for_function("!S.prac", timeout=8000)
        check("done", status().startswith("Practice done: 3 bookmarks in") and js("localStorage.getItem('pc-prac-progress')") is None, status())
        press("#secBtn")
        pick("Practise this song’s bookmarks")
        page.wait_for_function("S.playing && S.prac")
        check("this song's bookmarks straight away", "Practising 1 of 2: Morning · ★ One · repeat 1 of 2" in info(), info())
        open_song("Evening")
        check("choosing another song ends it", not js("S.prac") and not seen("#pracBar"))

        # ---------- bugs found when bookmarks moved to their own files (3.1.3) ----------
        open_song("Morning")
        set_marks(("a", "Morning", "One", 2, 3), ("b", "Morning", "Two", 12, 13), ("c", "Evening", "Three", 5, 6), ("p", "Morning", "Place", 40, None))
        js("S.loop.a = 2; S.loop.b = 3; S.loop.on = true; seek(2)")
        press("#secBtn")
        pick("★ Place")
        press("#play")
        wait(300)
        check("a bookmark without a loop plays from its place, also when another loop was on", js("songTime()") >= 40, str(js("songTime()")))
        js("stop()")
        # Esc
        press("#secBtn")
        page.keyboard.press("Escape")
        check("Esc closes the menu", not seen("#secMenu"))
        if seen("#secMenu"):
            press("#secBtn")
        # a bookmark opened during a playthrough
        press("#secBtn")
        pick("Practise this song’s bookmarks")
        page.wait_for_function("S.playing && S.prac")
        press("#secBtn")
        pick("★ Two")
        wait(200)
        check("opening a bookmark ends the playthrough", not js("S.prac") and not seen("#pracBar") and loop() == [12, 13, True])
        js("$('#pracStop').click()")
        # Next right at the end of a passage, without a pause
        item = lambda m, n, a, b: {"bm": {"id": m, "uid": "u-" + n, "libId": ids[n], "name": m, "a": a, "b": b, "win": 8}, "s": {"id": ids[n], "name": n, "uid": "u-" + n}, "rep": 1}
        js("(l) => { void pracStart(l); }", [item("a", "Morning", 2, 3), item("b", "Morning", 12, 14), item("x", "Morning", 20, 22), item("y", "Morning", 30, 32)])
        page.wait_for_function("S.playing && S.prac")
        page.wait_for_function("S.prac && S.prac.k === 1")
        press("#pracNext")
        wait(900)
        check("Next at the very end of a passage does not skip one", js("S.prac && S.prac.i") == 1, str(js("S.prac && S.prac.i")))
        js("$('#pracStop').click()")
        # two quick taps on Next, through another song
        js("(l) => { void pracStart(l); }", [item("a", "Morning", 2, 4), item("c", "Evening", 5, 7), item("b", "Morning", 12, 14)])
        page.wait_for_function("S.playing && S.prac")
        press("#pracNext")
        press("#pracNext")
        page.wait_for_function("S.prac && S.playing && !S.prac.busy", timeout=8000)
        wait(1200)
        check("two quick taps on Next: the right song with the right loop", js("S.prac && S.prac.i") == 2 and song() == "Morning" and loop() == [12, 14, True], f"{song()} {loop()}")
        js("$('#pracStop').click()")
        # slower practice in another song prepares only the loop
        open_song("Morning")
        js("window.WHOLE = 0; new MutationObserver(() => { if (/^Preparing/.test($('#status').textContent)) WHOLE++; }).observe($('#status'), { childList: true, characterData: true, subtree: true })")
        js("$('#tempo').value = '0.8'; $('#tempo').dispatchEvent(new Event('change'))")
        wait(2500)
        js("WHOLE = 0")
        js("(l) => { void pracStart(l); }", [item("c", "Evening", 5, 7)])
        page.wait_for_function("S.playing && S.prac", timeout=15000)
        check("slower, in another song: only the loop is prepared, not the whole song", js("S.rate") == 0.8 and js("WHOLE") == 0, str(js("WHOLE")))
        js("$('#pracStop').click(); $('#tempo').value = '1'; $('#tempo').dispatchEvent(new Event('change'))")
        # the number on the ribbon
        open_song("Morning")
        js("openWarmup(false)")
        page.wait_for_function("S.cur.warmup")
        wait(200)
        check("the warm-up shows no number of bookmarks", badge() == "", badge())
        open_song("Morning")
        # the keyboard in the dialog
        press("#secBtn")
        pick("Practise bookmarks…")
        page.wait_for_selector("#prList .pr-item")
        page.focus("#prList .pr-item input")
        page.keyboard.press("Space")
        check("ticking with the keyboard keeps your place", js("document.activeElement.matches('#prList .pr-item input')"), js("document.activeElement.outerHTML.slice(0, 80)"))
        say("Close")
        # storage full
        n = len(marks())
        js("() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pc-bookmarks') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; window.ROOM = () => { Storage.prototype.setItem = set; }; }")
        press("#secBtn")
        pick("Bookmark ")
        say("Save bookmark")
        check("storage full: says that it was not saved", len(marks()) == n and "Couldn’t save" in status(), status())
        js("ROOM()")

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
