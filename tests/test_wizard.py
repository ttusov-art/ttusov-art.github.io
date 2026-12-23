"""The new-song wizard (moderator, 3.8.0): its first page, each set-up step with Back, Skip and Next, that a step's controls go
back to the Editor, closing and going on later, the keys, and that members never see it. On a laptop and a phone.
Separating itself is in tests/test_separate.py.

Run from the repository folder:  python3 tests/test_wizard.py   (needs: pip install playwright)
Made-up songs only. Screenshots: /tmp/pc-wiz-….png
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready

# a fresh set-up, a fixed beat without beat 1 and a fixed key, so nothing is detected while the test runs
PREPARE = """async (id) => { const s = await libGet(id); s.setup = {}; s.beat = { bpm: 120, offset: 0, auto: false };
  s.musicKey = { tonic: 0, mode: 'major', auto: false }; await libPutRaw(s); }"""

SHOWN = """() => { const seen = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible', R = (e) => e.getBoundingClientRect();
  const on = [...document.querySelectorAll('#wizBody button, #wizBody .btn, .dock .ed-tool, #wizNav button')].filter(seen);
  return { page: document.body.dataset.wiz || null, title: $('#wizTitle').textContent, count: $('#wizCount').textContent,
    strip: [...document.querySelectorAll('#wizSteps .wiz-n')].map(e => e.textContent).join(' '),
    nav: [...document.querySelectorAll('#wizNav button')].filter(seen).map(b => b.textContent + (b.classList.contains('primary') ? '*' : '')),
    teal: on.filter(b => !b.disabled && getComputedStyle(b).backgroundColor === getComputedStyle($('#play')).backgroundColor).map(b => (b.querySelector('.ed-name') || b).textContent.trim()),
    graph: seen($('#lane')) ? Math.round(R($('#lane')).height) : 0, play: seen($('#play')),
    tabs: seen($('#tabBar')), header: seen($('header')), wide: document.documentElement.scrollWidth > innerWidth,
    scroll: document.documentElement.scrollHeight - innerHeight,
    out: on.filter(b => R(b).left < 0 || R(b).right > innerWidth + 1).map(b => b.id), msg: seen($('#status')) ? $('#status').textContent : $('#wizMsg').textContent, setup: S.setup }; }"""

# where the controls live when the wizard is closed
HOME = """() => [['#lyrText', '#lyrPanel'], ['#lyrPdfBtn', '#lyrTools'], ['#lyrApply', '#lyrPanel'], ['.gate-field', '#lineTools'], ['#beatRow', '#beatTools']]
  .every(([el, box]) => !!$(el).closest(box)) && !document.querySelector('.wiz-slot > *') && $('#beatRow').previousElementSibling.tagName === 'SUMMARY'"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []

        def start(**ctx):
            page = browser.new_context(**ctx).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://localhost:{srv.server_port}/")
            ready(page)
            page.evaluate("S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")
            page.evaluate(SONG, ["Morning", 0])
            page.evaluate(SONG, ["Evening", 2])
            ids = page.evaluate("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
            page.evaluate(PREPARE, ids["Morning"])
            page.evaluate("localStorage.setItem('pc-owner-parts', JSON.stringify(['Tenor'])); S.part = 'Tenor'; S.parts = ['Tenor', 'Alto 1']")
            return page, ids

        page, ids = start(viewport={"width": 1366, "height": 768}, color_scheme="dark")
        js, wait = page.evaluate, page.wait_for_timeout
        stored = lambda: js("(id) => libGet(id).then(s => s.setup)", ids["Morning"])

        def at(name):
            page.wait_for_function("(n) => (document.body.dataset.wiz || null) === n", arg=name)
            wait(150)
            return js(SHOWN)

        def shot(name, pg=None):
            (pg or page).screenshot(path=f"/tmp/pc-wiz-{name}.png")

        # ---------- the first page ----------
        js("$('#setupShow').click()")
        check("setting up needs a song", js("$('#status').textContent") == "Open a song from the library first." and js("!document.body.dataset.wiz"))
        js("$('#adminBtn').hidden = $('#adminTools').hidden = false; $('#adminBtn').click()")
        page.click("#wizNew")
        s = at("song")
        shot("song")
        check("Separate a new song opens the wizard: only the wizard shows", not (s["tabs"] or s["header"] or s["graph"] or s["play"]) and js("$('#adminScreen').hidden"), str(s))
        check("step 1 of 9, choosing the file is the one teal button", s["count"] == "Step 1 of 9" and s["teal"] == ["Choose song file"] and s["nav"] == ["Separate the song"], str(s))
        page.click("#wizNext")
        check("without a file it says so", at("song")["msg"] == "Choose a song file first.")
        page.set_input_files("#sepFile", {"name": "My_song.mp3", "mimeType": "audio/mpeg", "buffer": b"x"})
        check("the name comes from the file, and Separate the song is teal", js("$('#wizName').value") == "My song" and js(SHOWN)["teal"] == ["Separate the song"], str(js(SHOWN)["teal"]))
        page.fill("#wizName", "Our song")
        page.set_input_files("#sepFile", {"name": "Other.mp3", "mimeType": "audio/mpeg", "buffer": b"x"})
        page.set_input_files("#wizPdf", {"name": "words.pdf", "mimeType": "application/pdf", "buffer": b"x"})
        check("a name you typed stays; the PDF is kept", js("[$('#wizName').value, $('#wizFileName').textContent, $('#wizPdfName').textContent]") == ["Our song", "Other.mp3", "words.pdf"])
        page.select_option("#wizPart", "Alto 1")
        check("the voice range follows the part", js("$('#wizRange').value") == "high")
        page.focus("#wizName")
        page.keyboard.press("Escape")
        check("Esc in a field only leaves the field", js("document.body.dataset.wiz") == "song")
        page.keyboard.press("1")
        check("the tab keys do nothing here", js("S.mode") == "editor")
        page.keyboard.press("Escape")
        s = at(None)
        check("Esc closes the wizard; nothing was changed", s["tabs"] and js("S.part") != "Alto 1", js("S.part"))

        # ---------- the steps ----------
        js("(id) => openLibSong(id)", ids["Morning"])
        wait(700)
        js("$('#pitchTools').hidden = false")
        check("an unfinished song says how to go on", js("[$('#setupShow').textContent, $('#setupCont').textContent, $('#setupCont').hidden]") == ["Continue set-up: Other parts", "Continue set-up of Morning", False], js("$('#setupShow').textContent"))
        js("$('#setupShow').click()")
        s = at("cleanup")
        shot("cleanup")
        check("it opens at the first open step (the lyrics are there)", s["strip"] == "✓ ✓ ✓ 4 5 6 7 8 9" and s["count"] == "Step 4 of 9", str(s))
        check("the graph is there, everything fits the laptop screen", s["graph"] >= 260 and s["play"] and s["scroll"] <= 0 and not s["wide"], str([s["graph"], s["scroll"]]))
        check("the slider is in the wizard", js("$('#gateIn').getClientRects().length > 0 && !!$('#gateIn').closest('#wizBody')"))
        page.click("#wizBack")
        s = at("lyrics")
        shot("lyrics")
        check("Back: the lyrics page, without the graph and without Back", not s["graph"] and s["nav"] == ["Next*"] and js("$('#lyrText').closest('.wiz-page').dataset.page") == "lyrics", str(s["nav"]))
        words = page.input_value("#lyrText")
        page.fill("#lyrText", "")
        js("$('#lyrApply').click()")
        s = js(SHOWN)
        check("no lyrics: Skip is offered", s["nav"] == ["Skip this step", "Next"], str(s["nav"]))
        page.click("#wizNext")
        wait(150)
        check("Next names what is missing", js("document.body.dataset.wiz") == "lyrics" and js("$('#wizMsg').textContent").startswith("There are no lyrics yet."), js("$('#wizMsg').textContent"))
        page.fill("#lyrText", words)
        page.keyboard.press("Enter")
        check("Enter in the lyrics box is a new line, not Next", js("document.body.dataset.wiz") == "lyrics")
        page.click("#wizNext")
        s = at("cleanup")
        check("Next uses the typed lines", js("S.lyrics.map(l => l.text).join('|')") == words.strip().replace("\n", "|"), js("S.lyrics.length"))

        page.click("#editBtn")
        wait(200)
        check("Edit target line works inside the wizard", js("S.editMode && !!$('#edFill').getClientRects().length"))
        shot("cleanup-edit")
        js("S.sel = { a: 1, b: 1.5, m: 60 }; updateSelInfo(); $('#edUp').click()")
        page.click("#wizNext")
        s = at("smooth")
        shot("smooth")
        check("Next closes the editor without a question and marks the step", not js("S.editMode") and js("$('#dlgView').hidden") and s["setup"].get("cleanup") is True, str(s["setup"]))
        check("the slider is back in the Editor", js("!!$('.gate-field').closest('#lineTools')"))
        check("Smooth is the one teal button", s["teal"] == ["Smooth"] and s["nav"] == ["Back", "Skip this step", "Next"], str(s))
        page.click("#wizNext")
        check("Next waits for it and says why", at("smooth")["msg"].startswith("Tap Smooth first"))
        page.click("#wizSmooth")
        wait(300)
        s = js(SHOWN)
        check("Smooth: you stay to see it, Next is teal", s["page"] == "smooth" and s["setup"].get("smooth") is True and s["teal"] == ["Next"], str(s["teal"]))
        page.click(".wiz-page[data-page=smooth] .wiz-undo")
        wait(100)
        check("Undo: the step is open again", js(SHOWN)["teal"] == ["Smooth"] and not js("S.setup.smooth"))
        page.click("#wizSmooth")
        wait(300)
        js("$('#wizTitle').focus()")
        page.keyboard.press("Enter")
        s = at("tempo")
        shot("tempo")
        check("Enter is Next; the beat tools are here, all on one screen", js("!!$('#bpmIn').closest('#wizBody') && $('#bpmIn').getClientRects().length > 0") and s["graph"] >= 220 and s["scroll"] <= 0, str([s["graph"], s["scroll"]]))
        check("no beat 1 yet: that is the teal button", s["teal"] == ["Beat 1 here"], str(s["teal"]))
        page.click("#wizNext")
        check("Next asks for beat 1", at("tempo")["msg"].startswith("Set beat 1 first"))
        js("seek(0)")
        page.click("#bOne")
        wait(150)
        s = js(SHOWN)
        check("beat 1 set: Next is teal and the help says where", s["teal"] == ["Next"] and "Beat 1 is set at 0:00.0." in js("$('#wizHelp').textContent"), str(s["teal"]))
        page.click("#wizNext")
        s = at("align")
        check("tempo is done", s["setup"].get("tempo") is True and s["teal"] == ["Align to grid"], str(s))
        page.click("#wizSkip")
        s = at("timed")
        shot("timed")
        check("Skip: marked with a dash, saved", s["strip"] == "✓ ✓ ✓ ✓ ✓ ✓ – 8 9" and s["setup"].get("skipped") == {"align": True}, str(s["strip"]))
        check("Time lyrics is the teal button", s["teal"] == ["Time lyrics"], str(s["teal"]))
        page.click("#edTimeBtn")
        wait(300)
        shot("timing")
        check("timing works inside the wizard", js("!!S.tap && !!$('#lyrPlace').getClientRects().length"))
        page.keyboard.press("Space")
        page.click("#wizNext")
        s = at("share")
        shot("share")
        check("Next stops the timing; the last page names what was skipped", not js("S.tap") and "Not done: Align." in js("$('#wizHelp').textContent") and s["teal"] == ["Go to sharing"], js("$('#wizHelp').textContent"))
        page.click("#wizBack")
        at("timed")
        page.click("#wizBack")
        at("align")
        page.click("#wizAlign")
        wait(300)
        s = js(SHOWN)
        check("a skipped step can still be done", s["setup"].get("align") is True and s["strip"].startswith("✓ ✓ ✓ ✓ ✓ ✓ ✓"), str(s["strip"]))
        wait(700)
        kept = stored()
        check("everything is kept with the song", all(kept.get(k) is True for k in ("cleanup", "smooth", "tempo", "align", "timed")) and not kept.get("skipped"), str(kept))

        # ---------- close, go on, share ----------
        page.click("#wizClose")
        s = at(None)
        check("Close: the tabs are back, every control is at home", s["tabs"] and s["header"] and js(HOME) and js("S.mode") == "editor", str(s))
        check("nothing left to continue", js("[$('#setupShow').textContent, $('#setupCont').hidden]") == ["Set-up wizard", True])
        js("$('#setupShow').click()")
        at("share")
        page.click("#wizShare")
        at(None)
        wait(300)
        check("Go to sharing: Admin, with the share button pointed at", js("!$('#adminScreen').hidden && $('#shareMake').classList.contains('next-step')"))
        js("$('#adminClose').click()")

        # another song opens while a step shows (a link, an update): the wizard closes
        js("S.setup.hidden = false; delete S.setup.align; $('#setupShow').click()")
        at("align")
        js("(id) => openLibSong(id)", ids["Evening"])
        wait(700)
        check("another song: the wizard closes, controls at home", js(SHOWN)["page"] is None and js(HOME) and js("S.setup === null"))
        js("localStorage.setItem('pc-owner-parts', '[]')")
        js("(id) => openLibSong(id)", ids["Morning"])
        wait(500)
        check("members see no way in", js("$('#setupCont').hidden && !$('#setupShow').getClientRects().length && $('#adminBtn').hidden === false") or js("$('#setupCont').hidden"))

        # ---------- the phone: the graph first, the step under it ----------
        for w, h in ((340, 640), (412, 839)):
            phone, ids = start(viewport={"width": w, "height": h}, has_touch=True, is_mobile=True, color_scheme="dark" if w > 400 else "light")
            pjs = phone.evaluate
            seen = {}
            pjs("$('#adminBtn').hidden = $('#adminTools').hidden = false; $('#adminBtn').click()")
            phone.tap("#wizNew")
            phone.wait_for_function("document.body.dataset.wiz === 'song'")
            phone.wait_for_timeout(200)
            seen["song"] = pjs(SHOWN)
            shot(f"song-{w}", phone)
            phone.tap("#wizClose")
            phone.wait_for_function("!document.body.dataset.wiz")
            pjs("(id) => openLibSong(id)", ids["Morning"])
            phone.wait_for_timeout(600)
            pjs("$('#setupShow').click()")
            for step, act in (("cleanup", None), ("smooth", "#wizSmooth"), ("tempo", "#bOne"), ("align", "#wizAlign"), ("timed", None), ("share", None)):
                phone.wait_for_function("(n) => document.body.dataset.wiz === n", arg=step)
                phone.wait_for_timeout(250)
                seen[step] = pjs(SHOWN)
                if step != "share":
                    seen[step]["first"] = pjs("$('#lane').getBoundingClientRect().bottom <= $('#wizTop').getBoundingClientRect().top")
                shot(f"{step}-{w}", phone)
                if act:
                    phone.tap(act)
                    phone.wait_for_timeout(250)
                if step == "cleanup":
                    phone.tap("#editBtn")
                    phone.wait_for_timeout(250)
                    check(f"phone {w}: Edit target line has the screen, without the wizard", pjs("document.body.classList.contains('note-view') && !$('#wizTop').getClientRects().length && !$('#wizNav').getClientRects().length"))
                    phone.tap("#editBtn")
                    phone.wait_for_function("!S.editMode")
                    phone.wait_for_timeout(250)
                if step != "share":
                    phone.tap("#wizNext")
            check(f"phone {w}: nothing past the edge on any page", not any(x["wide"] or x["out"] for x in seen.values()), str({k: [x["wide"], x["out"]] for k, x in seen.items()}))
            check(f"phone {w}: the graph comes first, at least 220 high", all(x["graph"] >= 220 and x["first"] for k, x in seen.items() if "first" in x), str({k: x["graph"] for k, x in seen.items()}))
            check(f"phone {w}: Back, Skip and Next stay in reach at the bottom", all(x["nav"] for x in seen.values()))
        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
