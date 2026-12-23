"""The three tabs (Listen, Practise, Editor) and the Songs and Settings screens.

Run from the repository folder:  python3 tests/test_modes.py   (needs: pip install playwright)
Made-up songs; the microphone is a pretend one (a steady C3). Nothing is sent anywhere.
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from helpers import actions, screen, tab
from test_offline import ROOT, Site, check, failed, ready
from test_sharing import SONG
from test_takes import FAKE

# which tab shows which control (the rest of the page is in every tab)
# 3.2.28: the graph looks the same in every tab: the mic, the speed and the sound switches; no Key button on it
EVERY = ["#play", "#prevSong", "#nextSong", "#restart", "#time", "#status", "#lane", "#ovw", "#rTargetBox", "#rYou", "#micLbl", "#songName", "#songsBtn", "#settingsBtn", "#tabBar",
         "#guideBtn", "#backBtn", "#toneBtn", "#metBtn", "#spdBtn"]
LISTEN = ["#songLoop", "#secBtn"]
# 3.2.25: the sound switches are in Practise too; REC and the menu with Warm-up and Check-up sit in the play row; no live scores
# 3.2.26: no pitch-line button; the key is in the ⋯ menu in Practise, on the graph only in Editor
# 3.2.33: REC is gone, Play records in Practise
PRACTISE = ["#pracMore", "#secBtn"]
# 3.14.0: the Editor has its two tools in the play row instead of Bookmarks
EDITOR = ["#editBtn", "#edTimeBtn", "#lyrPanel"]
ONLY = {"listen": LISTEN, "practise": PRACTISE, "editor": EDITOR}

SHOWN = "(s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }"
# what must not change when the tab changes: the song, the loop, the speed, the sound and the microphone
STATE = """() => { const tr = window.MIC ? window.MIC.stream.getAudioTracks()[0] : null;
  return { song: S.cur.libId, name: $('#songName').textContent, loop: [S.loop.a, S.loop.b, S.loop.on], rate: S.rate, stretch: !!S.stretch, hq: !!S.stretchHQ, tempo: $('#tempo').value,
    mic: S.mic === window.M0, micOn: $('#micOn').checked, track: tr && tr.readyState, playing: S.playing, guide: $('#guideBtn').getAttribute('aria-pressed') }; }"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(FAKE)
        page.goto(base)
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.toneSound = 'tone'; localStorage.setItem('pc-owner-parts', '[\"Tenor\"]')")
        for k, name in enumerate(("Morning", "Evening")):
            js(SONG, [name, 2 * k])
        ids = js("libMeta().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        press, say, open_song = actions(js, wait, ids)
        mode = lambda: js("document.body.dataset.mode")
        seen = lambda sel: js(SHOWN, sel)
        current = lambda: js("[...document.querySelectorAll('#tabBar [aria-current]')].map(b => b.dataset.go)")
        key = lambda k: (page.keyboard.press(k), wait(250))

        # ---------- a new phone starts in Listen ----------
        check("a new phone starts in Listen", mode() == "listen" and current() == ["listen"] and js("S.mode") == "listen", f"{mode()} {current()}")
        check("the tab buttons say their key", js("[...document.querySelectorAll('#tabBar button')].map(b => b.title)") == ["Songs (O): your library; the number is how many songs this part has", "Listen (1)", "Practise (2)", "Editor (3)"])

        # ---------- each tab shows its controls and hides the others ----------
        open_song("Morning")
        wait(500)
        check("the pitch-line button and the L key are gone (3.2.26)", js("!document.querySelector('#trailBtn')"))
        for m in ("listen", "practise", "editor"):
            tab(page, m)
            wait(150)
            bad = [s for s in EVERY if not seen(s)]
            check(f"{m}: the always-there controls are shown", not bad, str(bad))
            check(f"{m}: its own controls are shown", all(seen(s) for s in ONLY[m]), str([s for s in ONLY[m] if not seen(s)]))
            others = [s for n, sels in ONLY.items() if n != m for s in sels if s not in ONLY[m]]
            check(f"{m}: the other tabs' controls are hidden", not any(seen(s) for s in others), str([s for s in others if seen(s)]))
            check(f"{m}: only its own tab button is current", current() == [m], str(current()))
        # the rule behind it: every control with data-tab is hidden exactly in the tabs it does not list
        wrong = js("""() => { const bad = []; for (const m of ['listen', 'practise', 'editor']) { document.body.dataset.mode = m;
            for (const e of document.querySelectorAll('[data-tab]')) { const tabs = e.dataset.tab.split(' ');
              if (!tabs.includes(m) && getComputedStyle(e).display !== 'none') bad.push(m + ' ' + (e.id || e.className)); } }
            document.body.dataset.mode = S.mode; return bad; }""")
        check("every data-tab control is hidden in the tabs it does not list", not wrong, str(wrong))
        check("the running bars have no data-tab (they show in every tab)", js("['#checkBar', '#pracBar', '#sugBar', '#repOffer'].every(s => !document.querySelector(s).hasAttribute('data-tab'))"))
        check("the pencil is gone", js("!document.querySelector('#edToggle')"))
        # Practise has the Listen look (3.2.24): no frames, a soft fill, 40 px; the main step stays teal
        tab(page, "practise")
        look = js("""() => { $('#result').hidden = false; $('#takesPanel').hidden = false; $('#takesPanel').open = true;
            const soft = getComputedStyle($('.hd-btns')).backgroundColor, out = [];
            for (const b of document.querySelectorAll('#checkCancel, #pracStop')) { const c = getComputedStyle(b);
              if (c.borderTopWidth !== '0px' || c.backgroundColor !== soft || c.minHeight !== '40px') out.push((b.id || b.className) + ' ' + c.borderTopWidth + ' ' + c.backgroundColor + ' ' + c.minHeight); }
            const p = getComputedStyle($('#checkFinish'));
            if (p.borderTopWidth !== '0px' || p.backgroundColor !== getComputedStyle($('#play')).backgroundColor) out.push('checkFinish ' + p.backgroundColor);
            $('#result').hidden = true; $('#takesPanel').hidden = true; return out; }""")
        check("Practise panels' buttons: no frame, soft fill, 40 px; Finish now teal like Play", not look, str(look))
        tab(page, "listen")

        # ---------- keys 1 2 3 ----------
        key("2")
        check("2 opens Practise", mode() == "practise")
        key("3")
        check("3 opens Editor", mode() == "editor")
        key("1")
        check("1 opens Listen", mode() == "listen")
        page.keyboard.press("Control+2")
        wait(200)
        check("Ctrl+2 does nothing", mode() == "listen")
        tab(page, "editor")
        page.locator("#lyrPanel > summary").click()
        page.locator("#lyrText").focus()
        page.keyboard.type("1 2 3")
        check("typing in a text field: the keys type, the tab stays", mode() == "editor" and js("$('#lyrText').value").endswith("1 2 3"), js("$('#lyrText').value"))
        js("$('#lyrText').blur()")
        key("?")
        key("1")
        check("with a dialog open the keys do nothing", mode() == "editor")
        page.keyboard.press("Escape")
        page.wait_for_selector("#dlgView", state="hidden")
        check("the keys are in the ? list", js("SHORTCUTS.flatMap(g => g[1]).filter(r => ['1', '2', '3'].includes(r[0])).map(r => r[1])") == ["Listen", "Practise", "Editor"])
        tab(page, "listen")

        # ---------- switching keeps the song, loop, speed, sound and microphone ----------
        js("S.loop.a = 2; S.loop.b = 5; S.loop.on = true; seek(1)")
        js("""() => { const s = $('#tempo'); if (![...s.options].some(o => +o.value === 0.8)) s.append(new Option('80%', '0.8')); s.value = '0.8'; s.dispatchEvent(new Event('change')); }""")
        page.wait_for_function("S.rate === 0.8 && (S.stretch || S.stretchHQ)", timeout=60000)
        js("$('#micOn').checked || $('#micOn').click()")
        js("void startMic()")
        page.wait_for_function("S.mic", timeout=8000)
        js("window.M0 = S.mic")
        press("#play")
        wait(700)
        before = js(STATE)
        check("the starting point: song open, loop and speed set, microphone on, playing", before["mic"] and before["track"] == "live" and before["playing"] and before["loop"] == [2, 5, True] and before["rate"] == 0.8 and (before["stretch"] or before["hq"]), str(before))
        for m in ("practise", "editor", "listen", "editor", "practise", "listen"):
            tab(page, m)
            wait(150)
        after = js(STATE)
        check("six switches later: song, loop, speed, microphone and sound are as they were", after == before, f"{before} -> {after}")
        press("#play")
        wait(200)

        # ---------- Listen: your line is drawn, the scores are not shown ----------
        tab(page, "listen")
        js("S.pts = []; seek(0.5)")
        press("#play")
        wait(1500)
        live = js("({ pts: S.pts.length, you: $('#rYou').textContent, mic: S.mic === window.M0 })")
        check("Listen with the microphone on: your pitch is read and drawn", live["pts"] > 10 and live["you"] != "–" and live["mic"], str(live))
        tab(page, "practise")
        press("#play")
        check("the microphone was never touched by the switches", js("S.mic === window.M0") and js("window.MIC.stream.getAudioTracks()[0].readyState") == "live")

        # ---------- a running check-up goes on in every tab ----------
        tab(page, "practise")
        js("S.loop.a = S.loop.b = null; S.loop.on = false; void checkupStart(1, 9, 'the test', false)")
        page.wait_for_function("S.check && S.playing", timeout=8000)
        for m in ("listen", "editor", "practise"):
            tab(page, m)
            wait(300)
            running = js("({ check: !!S.check, playing: S.playing, bar: $('#checkBar').getClientRects().length > 0, mic: S.mic === window.M0 })")
            check(f"the check-up keeps running in {m}, its bar stays", running["check"] and running["playing"] and running["bar"] and running["mic"], str(running))
        press("#checkCancel")
        wait(300)
        check("Cancel ends it", js("!S.check && $('#checkBar').hidden"))
        if js("S.playing"):
            press("#play")

        # ---------- leaving Editor closes the editor ----------
        tab(page, "editor")
        press("#editBtn")
        check("the editor is open in the Editor tab", js("S.editMode") and seen("#editBar"))
        tab(page, "listen")
        check("leaving Editor closes it", mode() == "listen" and not js("S.editMode || !!S.tap") and not seen("#editBar"), mode())
        tab(page, "editor")
        check("coming back: the editor's buttons are there, nothing is open", seen("#editBtn") and not js("S.editMode") and not seen("#editBar"))
        # an edit that is not sent yet: the question comes, and Keep working keeps you in Editor
        js("S.edSnap = null")
        press("#editBtn")
        js("S.sel = { a: 2.5, b: 3.495, m: null }; updateSelInfo()")
        press("#edUp")
        tab(page, "listen", wait=False)
        page.wait_for_selector("#dlgView:not([hidden])")
        asked = page.inner_text("#dlgView")
        check("an edit not sent yet: it asks before leaving Editor", "before leaving the Editor tab" in asked, asked[:200])
        page.locator("#dlgView").get_by_role("button", name="Keep working", exact=True).click()
        wait(400)
        check("Keep working: the tab does not change, the editor stays open", mode() == "editor" and js("S.editMode") and current() == ["editor"], mode())
        tab(page, "listen", wait=False)
        page.wait_for_selector("#dlgView:not([hidden])")
        page.locator("#dlgView").get_by_role("button", name="Cancel my edits", exact=True).click()
        page.wait_for_function("document.body.dataset.mode === 'listen'")
        check("Cancel my edits: then it leaves and the editor is closed", not js("S.editMode"))
        # a review is open: the editor cannot close, so the tab stays
        tab(page, "editor")
        press("#editBtn")
        js("S.sug = { fake: true, changes: [] }")  # a stand-in review: the graph draws its (empty) list of changes
        tab(page, "listen", wait=False)
        wait(500)
        check("during a review the tab stays in Editor", mode() == "editor" and js("S.editMode") and "reviewing" in page.inner_text("#status"), f"{mode()} {page.inner_text('#status')}")
        js("S.sug = null")
        press("#editBtn")
        tab(page, "listen")

        # ---------- the tab is remembered ----------
        tab(page, "practise")
        check("the tab is saved on this device", js("localStorage.getItem('pc-mode')") == "practise")
        page.reload()
        ready(page)
        check("after a reload the phone is in the same tab", mode() == "practise" and current() == ["practise"], mode())
        js("localStorage.setItem('pc-mode', 'nonsense')")
        page.reload()
        ready(page)
        check("a damaged saved value starts in Listen", mode() == "listen")
        tab(page, "editor")
        page.reload()
        ready(page)
        check("Editor is remembered too, with its buttons", mode() == "editor" and seen("#editBtn") and seen("#edTimeBtn"))
        fresh = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        fresh.goto(base)
        ready(fresh)
        check("another new phone starts in Listen", fresh.evaluate("document.body.dataset.mode") == "listen" and fresh.evaluate("localStorage.getItem('pc-mode')") is None)
        fresh.close()
        tab(page, "listen")

        # ---------- Songs and Settings ----------
        # Songs is the first tab (3.2.49): a screen above the tabs, which stay in sight
        check("Songs is the first tab, not in the header", js("$('#tabBar').firstElementChild.id") == "songsBtn" and js("[...$('.hd-btns').children].filter(b => !b.hidden).map(b => b.id)") == ["muteAll", "settingsBtn"])
        page.click("#songsBtn")
        fit = js("(() => { const r = $('#songsScreen').getBoundingClientRect(), t = $('#tabBar').getBoundingClientRect(); return [r.top, r.width === innerWidth, Math.abs(r.bottom - t.top) < 1.5]; })()")
        check("Songs opens above the tabs", fit == [0, True, True] and js("[...document.querySelectorAll('#tabBar [aria-current]')].map(b => b.id)") == ["songsBtn"], str(fit))
        check("the page and the play row behind it cannot be reached, the tabs can", js("[$('.wrap').inert, $('#dock .tr-play').inert, $('#dock').inert]") == [True, True, False] and js("document.activeElement.id") == "songsTitle")
        page.click("#tabListen")
        check("the tab you came from closes it", not seen("#songsScreen") and mode() == "listen" and current() == ["listen"] and js("!$('.wrap').inert && !$('#dock .tr-play').inert"))
        for m in ("practise", "editor", "listen"):
            tab(page, m)
            key("o")
            ok = seen("#songsScreen")
            page.keyboard.press("Escape")
            check(f"key O opens Songs, Esc goes back to {m}", ok and not seen("#songsScreen") and mode() == m)
        key("o")
        page.go_back()
        wait(400)
        check("the phone's Back leaves Songs, not the app", not seen("#songsScreen") and not seen("#backToast") and page.url.startswith(base))
        page.click("#songsBtn")
        page.click("#tabEditor")
        page.wait_for_function("document.body.dataset.mode === 'editor'")
        check("another tab from Songs", not seen("#songsScreen") and current() == ["editor"])
        page.click("#songsBtn")
        key("1")
        check("and with its key", not seen("#songsScreen") and mode() == "listen")
        for name in ("settings",):
            box, opener = f"#{name}Screen", f"#{name}Btn"
            check(f"{name}: closed at the start", not seen(box) and js("(s) => document.querySelector(s).getAttribute('aria-expanded')", opener) == "false")
            page.locator(opener).click()
            check(f"{name}: opens full screen", seen(box) and js("(s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight; }", box))
            check(f"{name}: the focus is on its heading", js("document.activeElement.id") == f"{name}Title")
            check(f"{name}: the page behind cannot be reached with Tab", js("$('.wrap').inert && $('#dock').inert"))
            check(f"{name}: the page behind does not scroll", js("getComputedStyle(document.documentElement).overflow") == "hidden")
            check(f"{name}: it has a Close button with a word", page.inner_text(f"#{name}Close") == "Close" and js("(s) => document.querySelector(s).getAttribute('aria-expanded')", opener) == "true")
            page.keyboard.press("Escape")
            wait(200)
            check(f"{name}: Esc closes it and the focus goes back to its button", not seen(box) and js("document.activeElement.id") == f"{name}Btn" and js("!$('.wrap').inert && !$('#tabBar').inert"))
            page.locator(opener).click()
            page.locator(f"#{name}Close").click()
            check(f"{name}: the Close button closes it", not seen(box))
            page.locator(opener).click()
            page.go_back()
            wait(400)
            check(f"{name}: the phone's Back closes it and the app stays", not seen(box) and not seen("#backToast") and page.url.startswith(base))
            for m in ("practise", "editor", "listen"):
                tab(page, m)
                page.locator(opener).click()
                ok = seen(box)
                page.keyboard.press("Escape")
                check(f"{name}: opens over {m}", ok and not seen(box))
        # in the Songs screen: its contents, and opening a song closes it
        screen(page, "songs")
        check("Songs holds the part list, the song list, Add songs and Load backing", all(seen(s) for s in ("#partSel", "#songList", "#guidePick", "#songPanel", "#libPanel")))
        check("the Songs tab shows how many songs", js("$('#libN').textContent") == "2" and seen("#libN"))
        rows = js("[...document.querySelectorAll('#songList .song-row b')].map(b => b.textContent)")
        check("both songs are listed", sorted(rows) == ["Evening", "Morning"], str(rows))
        js("[...document.querySelectorAll('#songList .song-row')].find(r => r.querySelector('b').textContent === 'Evening').querySelector('button').click()")
        page.wait_for_function("$('#songName').textContent === 'Evening'")
        check("opening a song closes the Songs screen", not seen("#songsScreen") and mode() == "listen")
        # Practise goes to Practise; with the microphone off it asks first
        was = js("$('#micOn').checked")
        js("$('#micOn').checked = true")
        screen(page, "songs")
        check("the open song stands out in the list", js("[...document.querySelectorAll('#songList .song-row.now b')].map(b => b.textContent)") == ["Evening"])
        page.locator("#songList .song-row", has_text="Morning").locator(".song-more").click()
        page.locator("#songList .song-row", has_text="Morning").get_by_role("button", name="Practise", exact=True).click()
        page.wait_for_function("$('#songName').textContent === 'Morning' && document.body.dataset.mode === 'practise'")
        check("a song's Practise button opens it in Practise", not seen("#songsScreen") and current() == ["practise"])
        tab(page, "listen")
        js("(on) => { $('#micOn').checked = on; }", was)
        # in the Settings screen: Settings, then unlocking Admin at the bottom (its tools have their own screen since 3.4.0)
        screen(page, "settings")
        order = js("(() => { const a = $('#setPanel'), b = $('#leadPanel'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); })()")
        check("Settings holds the settings and, below them, Admin", seen("#delay") and order and js("$('#leadPanel').querySelector('.screen-h').textContent").startswith("Admin"))
        heads = js("[...document.querySelectorAll('#settingsScreen .set-h')].map(h => h.textContent)")
        top = js("(() => { const R = (s) => document.querySelector(s).getBoundingClientRect(); return R('#delay').top < R('#helpPanel').top; })()")
        check("Settings starts with Delay, then Sound; Help further down; no volumes in Settings (3.2.37)", heads[:2] == ["Delay", "Sound"] and top and "Volume" not in heads and not js("!!$('#settingsScreen #volGuide')"), str(heads))
        # the main buttons keep their teal, the others are a soft fill without a frame (3.2.52: Unlock had lost it)
        look = js("(() => { const c = (s) => getComputedStyle($(s)); const teal = c('#play').backgroundColor; return [c('#adminUnlock').backgroundColor === teal, c('#linkGo').backgroundColor === teal, c('#calBtn').backgroundColor !== teal, c('#calBtn').borderTopWidth]; })()")
        check("Settings and Songs: calm buttons, teal main ones", look == [True, True, True, "0px"], str(look))
        screen(page, "settings", False)
        check("no page errors", not errors, "; ".join(errors[:3]))

        # ---------- a touch phone: the bar steps aside only for the keyboard (3.2.1: tapping the mic hid it) ----------
        phone = browser.new_context(**p.devices["Pixel 7"]).new_page()
        phone.on("pageerror", lambda e: errors.append(str(e)))
        phone.add_init_script(FAKE)
        phone.goto(base)
        ready(phone)
        bar = lambda: phone.evaluate(SHOWN, "#tabBar")
        phone.tap("#micLbl")  # a new phone: the box is ticked but not listening yet; the first tap starts listening
        phone.wait_for_timeout(300)
        for n in (1, 2):  # off, then on again
            before = phone.evaluate("$('#micOn').checked")
            phone.tap("#micLbl")
            phone.wait_for_timeout(300)
            after = phone.evaluate("$('#micOn').checked")
            check(f"phone: the tab bar stays after tapping the mic (tap {n}, {'on' if after else 'off'})", after != before and bar(), f"mic {before}->{after} bar={bar()} focus={phone.evaluate('document.activeElement.id')}")
        phone.tap("#tabEditor")
        phone.wait_for_timeout(300)
        phone.evaluate("$('#lyrPanel').open = true; $('#lyrText').focus()")
        phone.wait_for_timeout(200)
        check("phone: typing in a text field hides the tab bar", not bar())
        phone.evaluate("$('#lyrText').blur()")
        phone.wait_for_timeout(200)
        check("phone: the bar is back when typing ends", bar())
        # ---------- a phone: Play and the tabs are in sight without scrolling (3.2.2) ----------
        pjs, pwait = phone.evaluate, phone.wait_for_timeout
        pjs(SONG, ["Morning", 0])
        pids = pjs("libMeta().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        actions(pjs, pwait, pids)[2]("Morning")
        pwait(800)
        FIT = """() => { const r = (s) => document.querySelector(s).getBoundingClientRect();
          return { ih: innerHeight, sh: document.documentElement.scrollHeight, play: r('#play').bottom, tabs: r('#tabBar').bottom, lane: r('#lane').height,
            dock: r('#dock').top, status: r('#status').bottom, map: r('#ovw').bottom, foot: r('.lane-foot').height }; }"""
        phone.tap("#tabPractise")
        pwait(600)
        f = pjs(FIT)
        check("phone, practise: Play and the tabs are on the screen, nothing to scroll", f["play"] <= f["ih"] and f["tabs"] <= f["ih"] + 1 and f["sh"] <= f["ih"] + 1 and f["lane"] >= 220, str(f))
        # Listen (3.2.5): the graph, its map and the status line end where the bar starts; the sound row waits just behind
        # the see-through bar, and the page scrolls by that row only
        phone.tap("#tabListen")
        pwait(600)
        f = pjs(FIT)
        check("phone, listen: the song map and the status line end above the bar, Play and the tabs are on the screen",
              f["map"] <= f["dock"] + 1 and f["status"] <= f["dock"] + 1 and f["play"] <= f["ih"] and f["tabs"] <= f["ih"] + 1 and f["lane"] >= 220, str(f))
        phone.tap("#tabEditor")
        pwait(600)
        f = pjs(FIT)
        check("phone, editor: Play and the tabs stay on the screen", f["play"] <= f["ih"] and f["tabs"] <= f["ih"] + 1, str(f))
        phone.tap("#tabListen")
        pwait(400)
        # the status line: one line, a tap shows it all, and the graph makes room so Play stays in sight
        pjs("$('#status').textContent = 'A made-up message that is long enough to need more than one line on a phone screen, to see the tap.'")
        pwait(300)
        one = pjs("$('#status').getBoundingClientRect().height")
        phone.tap("#status")
        pwait(400)
        f = pjs(FIT)
        check("phone: a tap shows the whole status message", pjs("$('#status').getAttribute('aria-expanded')") == "true" and pjs("$('#status').getBoundingClientRect().height") > one * 1.5, f"one line {one}")
        check("phone: with the whole message, it and Play are still on the screen", f["play"] <= f["ih"] and f["status"] <= f["dock"] + 1, str(f))
        phone.tap("#status")
        pwait(300)
        check("phone: a second tap folds it to one line", pjs("$('#status').getBoundingClientRect().height") <= one + 1)
        # ---------- the speed is in Listen too since 3.2.28, with its key S ----------
        phone.tap("#tabListen")
        pwait(300)
        phone.keyboard.press("s")
        pwait(200)
        check("phone, listen: S opens the speed (3.2.28)", not pjs("$('#spdPop').hidden"))
        phone.keyboard.press("Escape")
        pwait(200)
        phone.tap("#tabPractise")
        pwait(300)
        phone.tap("#spdBtn")
        pwait(200)
        phone.tap("#tabListen")
        pwait(300)
        check("phone: an open speed slider closes when you go to Listen", pjs("$('#spdPop').hidden"))
        # 3.2.17: the readout sits on the graph, the mic too; picture buttons are rounded rectangles.
        g = pjs("(() => { const h = (s) => Math.round(document.querySelector(s).getBoundingClientRect().height); return [h('.lane-read'), h('#micLbl'), getComputedStyle($('#micLbl')).borderRadius, getComputedStyle($('#micLbl')).borderTopWidth, getComputedStyle($('.hd-btns')).borderTopWidth, getComputedStyle($('#muteAll')).borderTopWidth]; })()")
        check("phone: the readout box and the mic are 34 high (3.2.25: smaller on the graph), the mic a rounded rectangle, no frames; the header buttons are one group without frames", g[0] == g[1] == 34 and g[2] == "14px" and g[3] == g[4] == g[5] == "0px", str(g))
        # 3.2.39: the mic and the speed under it sit at the lower right, above the sound switches; Bookmarks is the last button of the play row
        PLACE = """(() => { const R = (s) => document.querySelector(s).getBoundingClientRect(), lw = R('.lane-wrap'), rd = R('.lane-read'), mic = R('#micLbl'), snd = R('.lane-snd'), last = $(S.mode === 'editor' ? '#edTimeBtn' : '.dock .lane-bm');
          $('#rTarget').textContent = $('#rYou').textContent = 'C♯4';
          const cut = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          const row = [...document.querySelectorAll('.dock .tr-play > *')].filter(e => e.getClientRects().length), rr = row.map(e => e.getBoundingClientRect());
          const gaps = rr.slice(1).map((r, i) => Math.round(r.left - rr[i].right));
          return { inGraph: rd.top >= lw.top && rd.left >= lw.left + 44 && rd.right <= lw.right, clear: !cut(mic, rd) && !cut(mic, snd),
            micLow: mic.top > lw.top + lw.height / 2 && Math.abs(mic.right - snd.right) <= 1, key: !!$('#rKeyBox'),
            full: $('.lane-read').scrollWidth <= $('.lane-read').clientWidth + 1,
            spdUnder: R('#spdBtn').top >= mic.bottom && R('#spdBtn').bottom <= snd.top && Math.abs(R('#spdBtn').right - mic.right) <= 1,
            bmLast: row[row.length - 1] === last, gaps: Math.min(...gaps),
            fits: rr[rr.length - 1].right <= innerWidth && rr[0].left >= 0 }; })()"""
        for w, h in ((412, 839), (360, 740)):
            phone.set_viewport_size({"width": w, "height": h})
            for t in ("Listen", "Practise", "Editor"):
                phone.tap("#tab" + t)
                pwait(300)
                pl = pjs(PLACE)
                check(f"phone {w} wide, {t}: the readout in the graph's top row, the mic and the speed under it at the lower right above the sound switches, Bookmarks (in the Editor Time lyrics) last in the play row, 8 px apart (3.2.39)",
                      pl["inGraph"] and pl["clear"] and pl["micLow"] and not pl["key"] and pl["full"] and pl["spdUnder"] and pl["bmLast"] and pl["gaps"] >= 8 and pl["fits"], str(pl))
            phone.screenshot(path=f"/tmp/pc-layout-{w}.png")
            phone.tap("#tabListen")
            pwait(300)
            phone.tap("#secBtn")
            pwait(300)
            m = pjs("""(() => { const m = $('#secMenu').getBoundingClientRect(), b = $('#secBtn').getBoundingClientRect(); return [!$('#secMenu').hidden, m.bottom <= b.top, m.top >= 0, m.left >= 0, m.right <= innerWidth]; })()""")
            phone.screenshot(path=f"/tmp/pc-bm-{w}.png")
            check(f"phone {w} wide: the Bookmarks menu opens upwards from the play row, all on the screen (3.2.39)", m == [True] * 5, str(m))
            phone.tap("#lane", position={"x": 80, "y": 15})
            pwait(200)
            check(f"phone {w} wide: a tap on the graph closes the Bookmarks menu", pjs("$('#secMenu').hidden"))
            pwait(200)
            phone.tap("#spdBtn")
            pwait(300)
            sp = pjs("""(() => { const p = $('#spdPop').getBoundingClientRect(), w = $('.lane-wrap').getBoundingClientRect(); return [!$('#spdPop').hidden, p.left >= w.left, p.right <= w.right, p.top >= w.top, p.bottom <= w.bottom]; })()""")
            phone.screenshot(path=f"/tmp/pc-spd-{w}.png")
            check(f"phone {w} wide: the speed slider opens left of the speed button, inside the graph (3.2.39)", sp == [True] * 5, str(sp))
            phone.tap("#lane", position={"x": 80, "y": 15})
            pwait(200)
        phone.set_viewport_size({"width": 412, "height": 839})
        phone.tap("#tabListen")
        pwait(300)
        # the Editor (3.2.55): every button on one line at 340 px, nothing past the edge, the folds remembered
        phone.set_viewport_size({"width": 340, "height": 760})
        phone.tap("#tabEditor")
        phone.wait_for_function("document.body.dataset.mode === 'editor'")
        pjs("$('#pitchTools').hidden = $('#lyrTools').hidden = false; document.querySelectorAll('.ed-sec').forEach(d => d.open = false)")
        for sel in ("#lineTools", "#beatTools", "#lyrPanel"):
            phone.tap(f"{sel} > summary")
        pwait(100)
        phone.tap("#editBtn")
        pwait(400)
        ragged = pjs("""(() => { const vis = (s) => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length);
              return { tall: vis('#edOver button, #pitchTools button, #lyrPanel button, #lyrPanel .btn').filter(b => b.getBoundingClientRect().height > 50).map(b => b.textContent),
                out: vis('#edOver button, #pitchTools *, #lyrPanel *').filter(e => e.getBoundingClientRect().right > innerWidth - 8).map(e => e.id || e.className), wide: document.documentElement.scrollWidth > innerWidth }; })()""")
        check("phone 340, Editor: buttons on one line, inside the screen", ragged == {"tall": [], "out": [], "wide": False}, str(ragged))
        # 3.6.0: Edit target line on a phone: the graph gets the screen, the tools float on it
        OVER = """(() => { const R = (e) => e.getBoundingClientRect(), g = R($('#lane')), vis = (s) => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length);
              const bs = vis('#edOver button'), taps = bs.map(b => { const r = R(b); return { id: b.id, l: r.left, r: r.right, t: (r.top + r.bottom) / 2 - 22, b: (r.top + r.bottom) / 2 + 22 }; });
              const cut = []; taps.forEach((a, i) => taps.slice(i + 1).forEach(c => { if (a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1) cut.push(a.id + '/' + c.id); }));
              return { ids: bs.map(b => b.id).sort(), h: g.height, cut, out: bs.filter(b => { const r = R(b); return r.left < g.left + 44 || r.right > g.right || r.top < g.top + 22 || r.bottom > g.bottom; }).map(b => b.id),
                narrow: bs.filter(b => R(b).width < 44).map(b => b.id), top: vis('header, .lyr, #editBar, #edFold').map(e => e.id || e.tagName),
                hit: bs.filter(b => { const r = R(b); return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest('button') !== b; }).map(b => b.id),
                play: R($('#ovw')).bottom <= R($('.dock')).top, chip: $('#edChip').textContent }; })()"""
        ALWAYS, WITH = ["edRedo", "edShL", "edShR", "edSplit", "edUndo"], ["edClearSel", "edDel", "edDown", "edFill", "edOctDown", "edOctUp", "edUp"]
        for w, h in ((340, 640), (360, 740), (412, 839)):  # sideways: test_fall_editor.py
            if pjs("S.editMode"):
                phone.tap("#editBtn")
            phone.wait_for_function("!S.editMode")
            phone.set_viewport_size({"width": w, "height": h})
            pwait(300)
            before = pjs("$('#lane').getBoundingClientRect().height")
            phone.tap("#editBtn")
            pwait(400)
            o = pjs(OVER)
            check(f"phone {w}, editing: a much higher graph, nothing above it, only the tools that work without a selection",
                  o["ids"] == ALWAYS and o["h"] >= before + 90 and not o["top"] and o["play"], f"{before} {o}")
            pjs("S.sel = { a: S.pos + 0.5, b: S.pos + 1.5, m: 60 }; updateSelInfo(); draw()")
            o = pjs(OVER)
            check(f"phone {w}, a selection: all tools on the graph, clear of the lyric labels, the keys and each other, 44 to the finger",
                  o["ids"] == sorted(ALWAYS + WITH) and not (o["out"] or o["cut"] or o["narrow"] or o["hit"]) and "–" in o["chip"], str(o))
            phone.screenshot(path=f"/tmp/pc-edit-{w}.png")
            pjs("S.sel = null; updateSelInfo()")
        phone.tap("#editBtn")
        phone.wait_for_function("!S.editMode")
        phone.set_viewport_size({"width": 340, "height": 760})
        pwait(300)
        phone.tap("#editBtn")
        pjs("S.sel = { a: 0, b: S.dur, m: 60 }; updateSelInfo(); S.edWas = Float32Array.from(S.tM)")
        moved = "(() => { const i = S.tM.findIndex(m => !isNaN(m)); return S.tM[i] - S.edWas[i]; })()"
        phone.tap("#edUp")
        up = pjs(moved)
        phone.tap("#edUndo")
        check("phone: a finger on ▲ ½ and Undo edits the line, and does not play", [up, pjs(moved)] == [1, 0] and not pjs("S.playing"), str([up, pjs(moved)]))
        phone.tap("#edClearSel")
        check("phone: ✕ clears the selection", pjs("S.sel === null && $('#edChip').textContent === ''"))
        pjs("S.edSnap = null; delete S.edWas")
        phone.tap("#editBtn")
        phone.wait_for_function("!S.editMode")
        pwait(300)
        back = pjs("[$('#editBtn .ed-name').textContent, $('.ed-grps').parentElement.id, $('#edOver').hidden, !!$('header').getClientRects().length]")
        check("phone: Done editing brings the header back and puts the note tools away", back == ["Edit target line", "editBar", True, True], str(back))
        lap = page.evaluate("matchMedia('(pointer:coarse)').matches || document.body.classList.contains('note-view')")
        check("laptop: no phone view", not lap)
        pjs("$('#pitchTools').hidden = false")
        phone.tap("#editBtn")
        pwait(200)
        phone.tap("#editBtn")
        pjs("$('#pitchTools').hidden = false")  # no key here, so ending the edit hid them again
        phone.tap("#beatTools > summary")
        pwait(100)
        check("the open parts of the Editor are remembered", pjs("JSON.parse(localStorage.getItem('pc-ed-open'))") == ["lineTools", "lyrPanel"], str(pjs("[localStorage.getItem('pc-ed-open'), [...document.querySelectorAll('.ed-sec')].map(d => d.id + d.open)]")))
        pjs("localStorage.removeItem('pc-ed-open'); document.querySelectorAll('.ed-sec').forEach(d => d.open = false); $('#pitchTools').hidden = $('#lyrTools').hidden = true")
        phone.set_viewport_size({"width": 412, "height": 839})
        phone.tap("#tabListen")
        pwait(300)
        # one size scale (3.2.8): 48 for the main rows, 40 for every other button
        sc = pjs("""(() => { const h = (s) => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().height));
          return { main: [...h('.dock .tr-play > button:not(#play)'), ...h('.dock .lane-bm .sec-btn'), ...h('#tabBar button')], play: h('#play')[0],
            corner: [getComputedStyle($('#prevSong')).borderRadius, getComputedStyle($('#play')).borderRadius], frame: getComputedStyle($('#prevSong')).borderTopWidth,
            small: [...h('.hd-btns > button'), ...h('.snd-btns button'), ...h('#sheetOpen3')],
            graph: [...h('#micLbl'), ...h('.lane-read'), ...h('.lane-snd button')] }; })()""")
        check("phone: main rows are 48 high, other buttons 40, those on the graph 34 (3.2.25), Play 56", set(sc["main"]) == {48} and set(sc["small"]) == {40} and set(sc["graph"]) == {34} and sc["play"] == 56, str(sc))
        check("phone: the play row has rounded rectangles without frames (3.2.17), Play's corner bigger", sc["corner"] == ["14px", "18px"] and sc["frame"] == "0px", str(sc))
        badge = pjs("(() => { const n = $('#libN'); n.hidden = false; n.textContent = '9'; const r = n.getBoundingClientRect(), b = $('#songsBtn').getBoundingClientRect(); return [r.left >= b.left && r.top >= b.top, r.right <= b.right, getComputedStyle(n).zIndex]; })()")
        check("phone: the song count stays inside the Songs tab", badge[0] and badge[1] and badge[2] == "1", str(badge))
        phone.tap("#songsBtn")
        pwait(300)
        phone.screenshot(path="/tmp/songs.png")
        phone.tap("#tabListen")
        pwait(300)
        phone.screenshot(path="/tmp/songs2.png")
        pjs("$('#libN').hidden = true")
        # ---------- 3.2.25: Practise has no panel under the graph; REC and ⋯ (Warm-up, Check-up) sit in the play row ----------
        lane_h = lambda: pjs("Math.round($('#lane').getBoundingClientRect().height)")
        for w, h in ((412, 839), (360, 740)):
            phone.set_viewport_size({"width": w, "height": h})
            phone.tap("#tabListen")
            pwait(400)
            listen_h = lane_h()
            places = lambda: pjs("['#prevSong', '#play', '#nextSong', '#restart', '#secBtn'].map(s => Math.round($(s).getBoundingClientRect().left))")
            listen_at = places()
            phone.tap("#tabPractise")
            pwait(400)
            check(f"phone {w} wide: the play row's shared buttons stay in place between Listen and Practise (3.5.2)", places() == listen_at, f"{listen_at} {places()}")
            row = pjs("""(() => { const r = $('.dock .tr-play').getBoundingClientRect(), hs = [...document.querySelectorAll('.dock .tr-play > *')].filter(e => e.getClientRects().length)
                .map(e => e.getBoundingClientRect()); return { fits: hs.every(b => b.left >= r.left && b.right <= r.right), n: hs.length,
                h: [$('#pracMore')].map(e => Math.round(e.getBoundingClientRect().height)), wide: document.documentElement.scrollWidth <= innerWidth }; })()""")
            check(f"phone {w} wide, Practise: the graph is as high as in Listen", lane_h() == listen_h, f"{lane_h()} {listen_h}")
            # 3.14.0: the Editor's tools are in the play row, where Listen has Repeat song and Bookmarks, so its graph is as high too, also for a member
            slots = lambda *ids: pjs("(ids) => ids.map(s => { const r = $(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })", list(ids))
            phone.tap("#tabListen")
            pwait(300)
            six = slots("#prevSong", "#play", "#nextSong", "#restart", "#songLoop", "#secBtn")
            phone.tap("#tabEditor")
            heights = []
            for member in (True, False):
                pjs("(m) => { $('#pitchTools').hidden = m; $('#reportBtn').hidden = !m; document.querySelectorAll('.member-tip').forEach(t => t.hidden = !m); }", member)
                pwait(300)
                heights.append(lane_h())
            check(f"phone {w} wide, Editor: the graph is as high as in Listen, for a member and for the moderator", heights == [listen_h] * 2, f"{heights} {listen_h}")
            mine = slots("#prevSong", "#play", "#nextSong", "#restart", "#editBtn", "#edTimeBtn")
            check(f"phone {w} wide, Editor: its two tools stand where Repeat song and Bookmarks are in Listen", mine == six, f"{mine} {six}")
            words = pjs("['#editBtn', '#edTimeBtn'].map(s => { const b = $(s), r = b.getBoundingClientRect(), t = b.querySelector('.ed-short').getBoundingClientRect(); return [b.querySelector('.ed-short').textContent, t.left >= r.left + 1 && t.right <= r.right - 1 && t.bottom <= r.bottom, b.textContent]; })")
            check(f"phone {w} wide, Editor: a short word under each picture, whole; the full name for a screen reader", words == [["Notes", True, "Edit target lineNotes"], ["Lyrics", True, "Time lyricsLyrics"]], str(words))
            row_at = lambda: slots("#prevSong", "#play", "#nextSong", "#restart", "#editBtn")
            still = row_at()
            phone.tap("#editBtn")
            phone.wait_for_function("S.editMode")
            pwait(300)
            check(f"phone {w} wide, editing: Done stands where Notes was, nothing in the row moves", row_at() == still and pjs("$('#editBtn .ed-short').textContent") == "Done", f"{row_at()} {still}")
            pjs("S.edSnap = null")
            phone.tap("#editBtn")
            phone.wait_for_function("!S.editMode")
            pjs("$('#pitchTools').hidden = true; $('#reportBtn').hidden = true")
            phone.tap("#tabPractise")
            pwait(400)
            check(f"phone {w} wide, Practise: six buttons in the play row (3.2.39: Bookmarks joined), ⋯ 48 high (44 on a narrow phone), nothing off the screen", row["fits"] and row["n"] == 6 and row["h"] == [48 if w > 370 else 44] and row["wide"], str(row))
        phone.set_viewport_size({"width": 412, "height": 839})
        pwait(300)
        menu = lambda: pjs("[!$('#pracMenu').hidden, $('#pracMore').getAttribute('aria-expanded')]")
        phone.tap("#pracMore")
        pwait(200)
        inside = pjs("(() => { const m = $('#pracMenu').getBoundingClientRect(); return m.top >= 0 && m.bottom <= $('.dock').getBoundingClientRect().top; })()")
        items = pjs("[...document.querySelectorAll('#pracMenu .pm-name')].map(e => e.textContent)")
        check("phone, Practise: ⋯ opens the menu above the play row: Warm-up, Check-up, Intervals, Key (3.12.7)", menu() == [True, "true"] and inside and items == ["Warm-up", "Check-up", "Intervals", "Key"], str([menu(), items]))
        check("phone: the menu says the song's key", pjs("$('#pracKeyV').textContent") not in ("", "–"), pjs("$('#pracKeyV').textContent"))
        phone.tap("#pracKey")
        pwait(400)
        check("phone: Key in the menu opens the key's piano and closes the menu", pjs("!$('#keyView').hidden") and menu() == [False, "false"], str(menu()))
        pjs("$('#kvClose').click()")
        pwait(200)
        phone.tap("#pracMore")
        pwait(200)
        phone.keyboard.press("Escape")
        pwait(200)
        check("phone: Esc closes the menu", menu() == [False, "false"], str(menu()))
        phone.tap("#pracMore")
        pwait(200)
        phone.tap("#lane", position={"x": 200, "y": 200})
        pwait(300)
        check("phone: a tap elsewhere closes the menu", menu() == [False, "false"], str(menu()))
        phone.tap("#pracMore")
        pwait(200)
        phone.tap("#tabListen")
        pwait(300)
        check("phone: going to Listen closes the menu", menu() == [False, "false"], str(menu()))
        phone.tap("#tabPractise")
        pwait(300)
        phone.tap("#pracMore")
        pwait(200)
        phone.tap("#checkBtn")
        pwait(400)
        check("phone: Check-up in the menu opens the check-up and closes the menu", menu() == [False, "false"] and pjs("!$('#dlgView').hidden"), str(menu()))
        pjs("$('#dlgView')._done && $('#dlgView')._done(null)")
        pwait(300)
        # 3.2.33: Play records in Practise: it says so and has a red dot; not in Listen, not with the microphone off
        was_playing = pjs("S.playing")
        check("phone, Practise, while the song plays: Play says Stop recording" if was_playing else "phone, Practise: (song stopped)", not was_playing or pjs("$('#play').getAttribute('aria-label')") == "Stop recording" or not pjs("$('#micOn').checked"))
        pjs("S.playing && stop()")
        pwait(200)
        play_says = lambda: pjs("[$('#play').getAttribute('aria-label'), $('#play').classList.contains('rec'), getComputedStyle($('#play'), '::before').content !== 'none']")
        on = pjs("$('#micOn').checked")
        check("phone, Practise: Play says Sing and record, with the red dot", play_says() == ["Sing and record", True, True] if on else play_says()[0] == "Play", str(play_says()))
        phone.tap("#tabListen")
        pwait(300)
        check("phone, Listen: Play is just Play", play_says() == ["Play", False, False], str(play_says()))
        phone.tap("#tabPractise")
        pwait(300)
        snd = pjs("$('#toneBtn').getAttribute('aria-pressed')")
        phone.tap("#toneBtn")
        pwait(200)
        phone.tap("#sndSwitch")
        pwait(200)
        check("phone, Practise: the sound switches are on the graph and work", pjs("$('#toneBtn').getAttribute('aria-pressed')") != snd)
        phone.tap("#sndSwitch")
        pwait(200)
        phone.tap("#toneBtn")
        pwait(200)
        phone.tap("#tabListen")
        pwait(300)
        # ---------- a phone: the header is one row, a long lyric line comes in parts on one line (3.2.3) ----------
        hd = pjs("(() => { const h = $('header').getBoundingClientRect(), s = $('#songName').getBoundingClientRect(), b = $('#settingsBtn').getBoundingClientRect(); return [h.height, s.top < b.bottom && s.bottom > b.top]; })()")
        check("phone: the app name, version, song and buttons share one row", hd[0] <= 60 and hd[1], str(hd))
        pjs("S.lyrics[0].text = 'A made-up lyric line that is far too long to fit on one line of a phone'; S.lyrBarKey = null")
        pjs("seek(1.05)")
        pwait(400)
        first = pjs("[$('#lyrNow').textContent, $('#lyrNext').textContent, $('#lyrNow').scrollWidth <= $('#lyrNow').clientWidth]")
        check("phone: a long lyric line shows its first part on one line, the rest below", first[2] and first[0].startswith("A made-up") and not first[1].startswith("A made-up") and len(first[0]) < 60, str(first))
        pjs("seek(2.5)")
        pwait(400)
        second = pjs("[$('#lyrNow').textContent, $('#lyrNow').scrollWidth <= $('#lyrNow').clientWidth]")
        check("phone: at its notes, the next part of the line takes over", second[0] == first[1] and second[1], str([first, second]))
        # ---------- the song map takes a tap that lands a little below its drawing (3.2.9: the status line took it) ----------
        phone.tap("#tabListen")
        pwait(300)
        m = pjs("(() => { const r = $('#ovw').getBoundingClientRect(); return { x: r.left + r.width * 0.7, drawn: r.top + 1 + 34, dur: S.dur }; })()")
        pjs("S.pos = 0")
        phone.touchscreen.tap(m["x"], m["drawn"] + 6)
        pwait(400)
        pos = pjs("S.pos")
        check("phone: a tap just below the song map's drawing still jumps there", abs(pos - 0.7 * m["dur"]) < 0.5, f"{pos} of {m['dur']}")
        check("phone: and the status line did not open from it", pjs("$('#status').getAttribute('aria-expanded')") == "false")
        # ---------- the sound switches are pictures on the graph, and the time sits beside the status line (3.2.13) ----------
        phone.tap("#tabListen")
        pwait(300)
        SND = """(() => { const t = $('#time').getBoundingClientRect(), card = $('.panel.lane').getBoundingClientRect(), g = $('.lane-wrap').getBoundingClientRect(),
            sn = $('.lane-snd').getBoundingClientRect(), sh = $('#sheetOpen3').getBoundingClientRect();
          return [t.right <= card.right, sn.bottom <= g.bottom && sn.right <= g.right && sn.left >= g.left, sh.bottom <= sn.top + 1,
            getComputedStyle($('#toneBtn')).borderRadius, Math.round(Math.abs(t.top - $('#status').getBoundingClientRect().top))]; })()"""
        for w, h in ((412, 839), (360, 740)):
            phone.set_viewport_size({"width": w, "height": h})
            pwait(400)
            r = pjs(SND)
            check(f"phone {w} wide: the sound switches are rounded pictures inside the graph, the sheet button (in the lyrics bar) above them, the time beside the status line",
                  r[0] and r[1] and r[2] and r[3] == "14px" and r[4] <= 3, str(r))
        phone.set_viewport_size({"width": 412, "height": 839})
        pwait(300)
        # 3.2.14: an "on" switch stays a little see-through; under the status line there is no empty row with a line
        on = pjs("getComputedStyle($('#backBtn')).backgroundColor")
        check("phone: a switch that is on is still a little see-through", "color(srgb" in on or "rgba(" in on, on)
        check("phone, listen: no empty row with a line under the status line", pjs("getComputedStyle($('.lane-foot')).display") == "none")
        for b in ("#guideBtn", "#backBtn", "#toneBtn", "#metBtn"):
            was = pjs(f"$('{b}').getAttribute('aria-pressed')")
            phone.tap(b)
            pwait(200)
            phone.tap("#sndSwitch")
            pwait(200)
            now = pjs(f"[$('{b}').getAttribute('aria-pressed'), !!$('{b} svg'), $('{b}').getAttribute('aria-label')]")
            phone.tap("#sndSwitch")
            pwait(200)
            phone.tap(b)
            pwait(200)
            check(f"phone: {b} switches, keeps its picture and its name", now[0] != was and now[1] and now[2] in ("Voice", "Backing", "Tone", "Click"), str([was, now]))
        # ---------- the sound pop-up: a switch opens its on/off and its volume (3.2.37) ----------
        phone.tap("#guideBtn")
        pwait(200)
        p = pjs("""(() => { const P = $('#sndPop'), r = P.getBoundingClientRect(), b = $('#guideBtn').getBoundingClientRect(), w = $('.lane-wrap').getBoundingClientRect();
          const rows = [...P.querySelectorAll('.snd-row')].filter(x => !x.hidden).map(x => x.dataset.snd);
          return [!P.hidden, $('#sndName').textContent, rows, r.bottom <= b.top, r.left >= w.left && r.right <= w.right, $('#guideBtn').getAttribute('aria-expanded'), $('#sndSwitch').textContent]; })()""")
        check("phone: tapping Voice opens its pop-up above the switches, inside the graph, with only the Voice slider", p == [True, "Voice", ["guide"], True, True, "true", "Turn off"], str(p))
        phone.screenshot(path="/tmp/pc-sound-pop.png")
        phone.tap("#backBtn")
        pwait(200)
        check("phone: tapping Backing shows Backing instead", pjs("[$('#sndName').textContent, $('#volBack').offsetParent !== null, $('#volGuide').offsetParent === null]") == ["Backing", True, True])
        phone.tap("#sndSwitch")
        pwait(200)
        check("phone: Turn off mutes the backing and says so", pjs("[S.backMuted, S.gBack ? S.gBack.gain.value : 0, $('#backBtn').getAttribute('aria-pressed'), $('#sndSwitch').textContent, $('#sndState').textContent]") == [True, 0, "false", "Turn on", "off"])
        pjs("(() => { const r = $('#volBack'); r.value = '1.2'; r.dispatchEvent(new Event('input', { bubbles: true })); })()")
        pwait(100)
        check("phone: moving the slider of a sound that is off turns it on, and the volume is kept", pjs("[S.backMuted, $('#volBackV').textContent, localStorage.getItem('pc-volback'), $('#sndSwitch').textContent]") == [False, "120%", "1.2", "Turn off"])
        phone.tap("#lane")
        pwait(200)
        check("phone: a tap on the graph closes it", pjs("[$('#sndPop').hidden, $('#backBtn').getAttribute('aria-expanded')]") == [True, "false"])
        phone.tap("#metBtn")
        pwait(200)
        phone.tap("#metBtn")
        pwait(200)
        check("phone: a second tap on the same switch closes it, and nothing was switched", pjs("[$('#sndPop').hidden, S.met.on]") == [True, False])
        phone.tap("#toneBtn")
        pwait(200)
        phone.go_back()
        pwait(300)
        check("phone: Back closes the pop-up and stays in the app", pjs("$('#sndPop').hidden && !!$('#lane')"))
        pjs("$('#metBtn').focus()")
        phone.keyboard.press("Enter")
        pwait(200)
        check("keyboard: Enter on Click opens it with the slider focused", pjs("[!$('#sndPop').hidden, document.activeElement.id]") == [True, "volMet"])
        phone.keyboard.press("ArrowRight")
        pwait(100)
        check("keyboard: an arrow key sets the click volume, it does not move the playhead", pjs("$('#volMetV').textContent") == "80%")
        phone.keyboard.press("Escape")
        pwait(200)
        check("keyboard: Esc closes it and gives the focus back to Click", pjs("[$('#sndPop').hidden, document.activeElement.id]") == [True, "metBtn"])
        # ---------- 3.2.40: a tap on the graph that closes a pop-up or menu does not play or pause ----------
        for opener, pop in (("#guideBtn", "#sndPop"), ("#spdBtn", "#spdPop"), ("#secBtn", "#secMenu")):
            pjs("stop()")
            phone.tap(opener)
            pwait(250)
            phone.tap("#lane", position={"x": 80, "y": 15})
            pwait(300)
            check(f"phone: a tap on the graph closes {pop} and does not start the song", pjs(f"[$('{pop}').hidden, S.playing]") == [True, False], str(pjs(f"[$('{pop}').hidden, S.playing]")))
        phone.tap("#lane", position={"x": 80, "y": 15})
        pwait(300)
        check("phone: the next tap on the graph plays again", pjs("S.playing"))
        pjs("stop()")
        # ---------- 3.2.41: Practise asks for the microphone when it is off ----------
        btn = lambda name: phone.locator("#dlgBtns button", has_text=name)
        pjs("stop()")
        phone.tap("#tabListen")
        pwait(300)
        pjs("$('#micOn').checked && $('#micOn').click()")
        pwait(200)
        phone.tap("#tabPractise")
        pwait(300)
        d = pjs("[!$('#dlgView').hidden, $('#dlgTitle').textContent, [...document.querySelectorAll('#dlgBtns button')].map(b => b.textContent)]")
        check("phone, mic off: Practise asks first", d == [True, "Turn on the microphone?", ["Turn on microphone", "Stay in Listen"]], str(d))
        btn("Stay in Listen").tap()
        pwait(300)
        check("phone: Stay in Listen keeps Listen, the mic stays off", pjs("[S.mode, $('#micOn').checked, $('#dlgView').hidden]") == ["listen", False, True])
        phone.tap("#tabPractise")
        pwait(300)
        phone.go_back()
        pwait(400)
        check("phone: Back says no too", pjs("[S.mode, $('#dlgView').hidden]") == ["listen", True])
        phone.tap("#tabPractise")
        pwait(300)
        btn("Turn on microphone").tap()
        phone.wait_for_function("S.mode === 'practise' && !!S.mic", timeout=8000)
        check("phone: Turn on microphone opens Practise with the mic listening, and it is remembered", pjs("[$('#micOn').checked, localStorage.getItem('pc-mic-on')]") == [True, "1"])
        phone.tap("#tabListen")
        pwait(300)
        phone.tap("#tabPractise")
        pwait(300)
        check("phone, mic on: Practise opens without a question", pjs("[S.mode, $('#dlgView').hidden]") == ["practise", True])
        pjs("localStorage.setItem('pc-mic-on', '0'); localStorage.setItem('pc-mode', 'practise')")
        phone.reload()
        ready(phone)
        check("phone: the app never starts in Practise with the mic off, and asks nothing", pjs("[S.mode, $('#dlgView').hidden]") == ["listen", True])
        pjs("localStorage.setItem('pc-mic-on', '1')")
        phone.reload()
        ready(phone)
        # ---------- Settings → Help (3.2.5: it was "Expand for info" under the graph) ----------
        phone.tap("#settingsBtn")
        pwait(400)
        hp = pjs("[getComputedStyle($('#helpPanel')).display !== 'none', $('#laneHint').innerText]")
        check("phone: Settings starts with Help: getting started and how editing works", hp[0] and "Getting started" in hp[1] and "Editing the pitch line" in hp[1] and "Long-press" in hp[1], str(hp)[:200])
        phone.tap("#settingsClose")
        pwait(300)
        check("no page errors on the phone", not errors, "; ".join(errors[:3]))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
