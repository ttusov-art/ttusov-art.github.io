"""A phone held sideways (3.10.0): the notes fall onto a piano. Layout at three sizes, fingers, zoom, and turning the phone. Made-up songs only.

Run from the repository folder:  python3 tests/test_fall.py   (needs: pip install playwright)
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from helpers import screen, tab
from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready
from test_touch import Hand

# every control you can see: is it whole inside the screen, and does a finger in its middle reach it?
REACH = """() => [...document.querySelectorAll('button, label.mic-btn, #rTargetBox, #ovw')].filter((b) => {
    const r = b.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(b).visibility === 'hidden') return false;
    if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return true;
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(at && (b.contains(at) || at.contains(b)));
  }).map((b) => b.id || b.textContent.trim())"""

# what in a pop-up is cut off or covered: its slider, words and buttons
SEEN = """(sel) => { const p = $(sel), box = p.getBoundingClientRect();
    return [...p.querySelectorAll('input, button, b, span')].filter((x) => { const r = x.getBoundingClientRect(); if (!r.width || !r.height) return false;
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.bottom > box.bottom + 1 || !p.contains(at); }).map((x) => x.id || x.textContent); }"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        errors = []

        def open_app(w, h, touch=True):
            page = browser.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch, permissions=["microphone"]).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://localhost:{srv.server_port}/")
            ready(page)
            page.evaluate(SONG, ["Morning", 0])
            page.evaluate("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]'); libMeta().then(l => openLibSong(l[0].id))")
            page.wait_for_function("S.beat && S.mkey", timeout=40000)
            page.evaluate("S.beat = { bpm: 120, offset: 0, auto: false }; S.pdelay = 0; seek(10)")
            page.wait_for_function("!document.querySelector('#bootView')")
            return page

        falls = lambda pg: pg.evaluate("document.body.classList.contains('fall')")

        # ---------- everything is on the screen and can be tapped ----------
        for w, h in ((640, 280), (725, 336), (915, 412)):
            page = open_app(w, h)
            for name in ("listen", "practise"):
                tab(page, name)
                page.wait_for_timeout(250)
                lost = page.evaluate(REACH)
                check(f"{w} × {h}, {name}: all buttons in reach", falls(page) and lost == [], str(lost))
            size = page.evaluate("[document.documentElement.scrollWidth, $('#lane').clientHeight / innerHeight, $('#lane').clientWidth / innerWidth]")
            at = page.evaluate("Object.fromEntries(['prevSong', 'nextSong', 'restart', 'secBtn', 'play', 'lane', 'ovw'].map((id) => [id, document.getElementById(id).getBoundingClientRect().toJSON()]))")
            check(f"{w} × {h}: the song map is right of the graph", at["ovw"]["left"] >= at["lane"]["right"] - 1, str(at))
            check(f"{w} × {h}: the play buttons are calm: none above 48 px", all(at[k]["width"] <= 48 and at[k]["height"] <= 48 for k in ("prevSong", "nextSong", "restart", "secBtn", "play")), str(at))
            if h > 310:
                tops = [at[k]["top"] for k in ("secBtn", "restart", "nextSong", "play", "prevSong")]
                check(f"{w} × {h}: one column in the upright order, turned: Previous lowest, then Play", tops == sorted(tops) and at["lane"]["width"] > w * 0.7, str(at))
            # a song with a small range gets more keys, not wider ones (3.12.5); their names still fit from 22 px on
            view = page.evaluate("[S.view.lo, S.view.hi]")
            white = (at["lane"]["width"] - 8) / (view[1] - view[0] + 1) * 12 / 7
            check(f"{w} × {h}: the white keys are 22 to 25 px wide, the song in the middle", 22 <= white <= 25 and abs(sum(view) / 2 - 54) <= 1, str([white, view]))
            tabs = page.evaluate("[...document.querySelectorAll('#tabBar button')].map((b) => b.getBoundingClientRect().toJSON())")
            check(f"{w} × {h}: the tabs stand right of the play buttons, Songs lowest, all the same height", all(q["left"] >= at["play"]["right"] for q in tabs) and all(b["bottom"] <= a["top"] + 1 and abs(a["height"] - b["height"]) < 1 for a, b in zip(tabs, tabs[1:])), str(tabs))
            # the graph's own buttons are on it as upright, apart from each other and clear of the keys (3.11.2)
            line = page.evaluate("['#lyrNow', '#songName', '.st-row .time', '#fullBtn'].map((q) => $(q).getBoundingClientRect().toJSON())")
            lyr, name, time, full = line
            check(f"{w} × {h}: the lyrics have the top line, the time at its end", lyr["right"] <= time["left"] and time["bottom"] <= at["lane"]["top"] + 1 and time["left"] > at["lane"]["right"] - 130, str(line))
            check(f"{w} × {h}: the title reads upwards at the left edge, under the buttons", name["height"] > name["width"] * 3 and name["right"] <= at["lane"]["left"] and name["top"] >= full["bottom"] and name["bottom"] <= h, str(line))
            hd = page.evaluate("['settingsBtn', 'muteAll', 'fullBtn'].map((id) => document.getElementById(id).getBoundingClientRect().toJSON())")
            check(f"{w} × {h}: Settings, mute and full screen under each other, 44 px high", all(r["height"] == 44 for r in hd) and all(abs(a["bottom"] - b["top"]) < 1 for a, b in zip(hd, hd[1:])), str(hd))
            on = page.evaluate("""() => { const g = $('#lane').getBoundingClientRect(), r = ['guideBtn', 'backBtn', 'toneBtn', 'metBtn', 'micLbl', 'spdBtn'].map((id) => document.getElementById(id)).concat($('.lane-read')).map((b) => b.getBoundingClientRect());
                const keys = g.bottom - parseFloat(getComputedStyle(document.body).getPropertyValue('--keys-h')), read = r[6];
                return [r.slice(0, 6).every((a) => a.left > g.left + g.width / 3 && a.right <= g.right && a.top >= read.bottom && a.bottom <= keys) && read.top < g.top + 10,
                  r.every((a, i) => r.every((b, k) => i === k || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top))]; }""")
            check(f"{w} × {h}: the sound buttons are at the graph's lower right, the readout top right, apart", on == [True, True], str(on))
            check(f"{w} × {h}: no sideways scrolling, the graph has the height", size[0] <= w and size[1] > 0.77 and size[2] > 0.4, str(size))
            for b, m in (("#secBtn", "#secMenu"), ("#pracMore", "#pracMenu"), ("#guideBtn", "#sndPop"), ("#spdBtn", "#spdPop")):
                page.locator(b).tap()
                r = page.locator(m).bounding_box()
                right = min(page.locator(k).bounding_box()["x"] for k in ("#play", "#prevSong", "#restart"))
                check(f"{w} × {h}: {m} opens beside the buttons", r and r["x"] >= 0 and r["y"] >= 0 and r["y"] + r["height"] <= h and r["x"] + r["width"] <= right, str(r))
                if m in ("#sndPop", "#spdPop"):
                    seen = page.evaluate(SEEN, m)
                    check(f"{w} × {h}: {m} is whole, nothing lies on it", seen == [], str(seen))
                page.locator(b).tap()
            # the lyrics sheet: its buttons left and right, the lyrics as high as the screen (3.11.0)
            page.locator("#sheetOpen3").tap()
            page.wait_for_timeout(250)
            b = page.evaluate("Object.fromEntries(['shapesAll', 'sheetSmaller', 'sheetBigger', 'sheetClose', 'sheetBm', 'sheetVoice', 'sheetPlay'].map((id) => [id, document.getElementById(id).getBoundingClientRect().toJSON()]))")
            text = page.locator(".sheet-body").bounding_box()
            left, right = text["x"], text["x"] + text["width"]
            whole = all(r["top"] >= 0 and r["bottom"] <= h and r["left"] >= 0 and r["right"] <= w and 36 <= r["height"] <= 44 and r["width"] <= 44 for r in b.values())
            sides = all(b[k]["right"] <= left for k in list(b)[:3]) and all(b[k]["left"] >= right for k in list(b)[3:])
            order = [b[k]["top"] for k in ("sheetClose", "sheetBm", "sheetVoice", "sheetPlay")]
            apart = all(b[k]["bottom"] < b[n]["top"] for k, n in (("shapesAll", "sheetSmaller"), ("sheetSmaller", "sheetBigger"), ("sheetClose", "sheetBm"), ("sheetBm", "sheetVoice"), ("sheetVoice", "sheetPlay")))
            check(f"{w} × {h}: lyrics sheet: buttons left and right, whole and apart", whole and sides and apart and order == sorted(order), str(b))
            check(f"{w} × {h}: the lyrics have the whole height", text["height"] == h and text["width"] > w - 115, str(text))
            # small to the eye, 44 px to the finger, and no two of them share a place (3.11.4)
            reach = page.evaluate("""(ids) => ids.map((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
                return [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([a, c]) => e.contains(document.elementFromPoint(x + a, y + c))); })""", list(b))
            check(f"{w} × {h}: lyrics sheet: every button can be tapped on 44 px", all(reach), str(dict(zip(b, reach))))
            page.locator("#sheetBm").tap()
            m = page.locator("#secMenu").bounding_box()
            check(f"{w} × {h}: its Bookmarks menu opens beside the buttons", m and m["x"] >= 0 and m["y"] >= 0 and m["y"] + m["height"] <= h and m["x"] + m["width"] <= right, str(m))
            page.locator("#sheetBm").tap()
            page.locator("#sheetClose").tap()
            check(f"{w} × {h}: Close closes it", page.locator("#sheetView").is_hidden())
            page.evaluate("import('./js/ui/messages.js').then((m) => m.setStatus('Couldn’t save the bookmark on this device. Free some storage, then try again.', true))")
            st = page.locator("#status").bounding_box()
            text = page.evaluate("[$('#status').scrollHeight, $('#status').clientHeight]")
            check(f"{w} × {h}: a warning can be read", st and st["y"] + st["height"] <= h and st["height"] > 20 and text[0] <= text[1] + 1, str([st, text]))
            page.evaluate("import('./js/ui/messages.js').then((m) => m.setStatus('Fine.'))")
            check(f"{w} × {h}: an everyday message takes no room", page.locator("#status").is_hidden())
            page.context.close()

        # ---------- fingers ----------
        page = open_app(725, 336)
        js, hand = page.evaluate, Hand(page)
        tab(page, "listen")
        page.wait_for_timeout(300)
        box = page.locator("#lane").bounding_box()
        keys = js("parseFloat(getComputedStyle(document.body).getPropertyValue('--keys-h'))")
        line = box["y"] + box["height"] - keys                       # the playhead: the top of the keys
        pps = lambda: (box["height"] - keys) / js("S.win")
        rh = (box["width"] - 8) / js("S.view.hi - S.view.lo + 1")
        x = lambda m: box["x"] + 4 + (m - js("S.view.lo") + 0.5) * rh  # the middle of a note's row
        y = lambda t: line - (t - js("S.pos")) * pps()
        near = lambda a, b, tol=0.1: a is not None and abs(a - b) <= tol

        def tap(px, py):
            hand.down(px, py)
            page.wait_for_timeout(40)
            hand.up()

        tap(x(48), line - 100)  # clear of the buttons on the graph
        page.wait_for_timeout(150)
        on = js("S.playing")
        tap(x(48), line - 100)  # clear of the buttons on the graph
        check("a tap plays and pauses", on and not js("S.playing"))
        js("seek(10)")
        far, near_line = y(12), y(10.5)
        check("later notes are higher up", far < near_line < line)
        hand.down(x(52), far)
        hand.move(x(52), far + pps(), steps=10)
        page.wait_for_timeout(150)
        hand.up()
        check("pulling the notes down moves on in the song", near(js("S.pos"), 11), str(js("S.pos")))
        js("seek(10)")
        hand.down(x(50), far)
        hand.move(x(56), far, steps=8)
        page.wait_for_timeout(120)
        hand.up()
        check("a sideways slip does nothing", js("[S.pos, S.playing]") == [10, False], str(js("[S.pos, S.playing]")))

        for t in (11, 13):
            hand.down(x(52), y(t) - 3)
            page.wait_for_timeout(700)
            hand.up()
        check("hold twice: a loop", js("[S.loop.a, S.loop.b]") == [11, 13], str(js("[S.loop.a, S.loop.b]")))
        mid = box["x"] + box["width"] / 2
        hand.down(mid, y(13))
        hand.move(mid, y(12) - 2)
        hand.up()
        check("its handle moves the end", js("[S.loop.a, S.loop.b]") == [11, 12], str(js("[S.loop.a, S.loop.b]")))
        js("S.loop.a = S.loop.b = null; S.loop.on = false; draw()")

        # ---------- the piano ----------
        def press(px, py):
            hand.down(px, py)
            m = js("S.kbNote")
            hand.up()
            return m

        high, low = line + 10, box["y"] + box["height"] - 8
        lo, hi = js("[S.view.lo, S.view.hi]")
        back = [press(x(m), high) for m in range(lo + 1, hi)]
        check("at the back every note sounds under its own row", back == list(range(lo + 1, hi)), str(back))
        front = [press(box["x"] + 4 + (48 + (i + 0.5) * 12 / 7 - lo) * rh, low) for i in range(7)]
        check("at the front only white keys, equally wide", front == [48, 50, 52, 53, 55, 57, 59], str(front))
        # a note falls onto its key: the target's colour stands right above the line, at the pressed key
        js("seek(10.2)")
        want = js("Math.round(S.tM[Math.round(10.2 / 0.01)])")
        lit = js("""([px, py]) => { const c = $('#lane'), k = c.width / c.clientWidth, d = (a, b) => [...c.getContext('2d').getImageData(Math.round(a * k), Math.round(b * k), 1, 1).data];
            return px.map((q) => d(q, py)); }""", [[x(want) - box["x"], x(want + 3) - box["x"]], line - 8 - box["y"]])
        check("the line stands above the key that is lit", lit[0][1] > lit[0][0] + 20 and lit[1] != lit[0], str([want, lit]))
        # your voice's dot: on the keys, not on the line; between two notes it stands between their keys (3.12.6)
        dot = js('''([places]) => { const c = $('#lane'), k = c.width / c.clientWidth, was = S.live, out = [];
            const px = () => places.map(([a, b]) => [...c.getContext('2d').getImageData(Math.round(a * k), Math.round(b * k), 1, 1).data].join());
            S.live = NaN; draw(); const off = px(); S.live = 50.5; draw(); const on = px(); S.live = was; draw();
            return off.map((o, i) => o !== on[i]); }''', [[[x(50.5) - box["x"], line + keys * 0.28 - box["y"]], [x(50.5) - box["x"], line - 6 - box["y"]]]])
        check("your voice's dot is on the keys, not on the line", dot == [True, False], str(dot))
        check("the finger lets go of the key", js("[S.kbNote, !!S.key]") == [None, False])

        # ---------- the song map stands upright, its start at the bottom ----------
        ov = page.locator("#ovw").bounding_box()
        tap(ov["x"] + 15, ov["y"] + ov["height"] * 0.25)
        check("a tap high on the song map jumps to a late place", near(js("S.pos"), 45, 1.5), str(js("S.pos")))
        js("seek(10)")

        # ---------- zoom, and turning the phone ----------
        hand.down(x(50), line - 60)
        hand.down(x(50), line - 100, 1)
        hand.move(x(50), line - 140, 1)
        hand.up(1)
        hand.up()
        win = js("S.win")
        check("two fingers apart zoom in", near(win, 2.5, 0.2), str(win))
        page.set_viewport_size({"width": 384, "height": 725})
        page.wait_for_function("!document.body.classList.contains('fall')")
        page.wait_for_timeout(300)
        lane = page.locator("#lane").bounding_box()
        check("upright: the usual page with its own zoom", js("S.win") == 8 and lane["width"] > 340 and js("getComputedStyle($('#dock')).display") != "contents", str([js("S.win"), lane]))
        check("and its own note range, close to the song's", js("[S.view.lo, S.view.hi]") == [46, 62], str(js("[S.view.lo, S.view.hi]")))
        hand.down(lane["x"] + 20, lane["y"] + lane["height"] / 2)
        check("and its keys on the left", js("S.kbNote") is not None)
        hand.up()
        js("play()")
        page.set_viewport_size({"width": 725, "height": 336})
        page.wait_for_function("document.body.classList.contains('fall')")
        page.wait_for_timeout(300)
        check("turned while playing: plays on, the zoom is back", js("S.playing") and near(js("S.win"), win, 0.01), str(js("[S.playing, S.win]")))
        js("stop()")
        # a range set with two fingers stays when the phone is turned; Auto goes back to the wide one (3.12.5)
        view = lambda: js("[S.view.lo, S.view.hi]")
        wide = view()
        hand.down(x(52), line + 20)
        hand.down(x(56), line + 20, 1)
        hand.move(x(62), line + 20, 1)
        hand.up(1)
        hand.up()
        own = view()
        page.set_viewport_size({"width": 384, "height": 725})
        page.wait_for_function("!document.body.classList.contains('fall')")
        page.wait_for_timeout(300)
        upright = view()
        page.set_viewport_size({"width": 725, "height": 336})
        page.wait_for_function("document.body.classList.contains('fall')")
        page.wait_for_timeout(300)
        check("a range you set yourself stays, whichever way you hold the phone", own[1] - own[0] < wide[1] - wide[0] and upright == own == view(), str([wide, own, upright, view()]))
        page.locator("#kbAuto").tap()
        check("Auto brings the wide range back", view() == wide, str([wide, view()]))

        # ---------- full screen (3.16.0) ----------
        full = lambda: js("[!!document.fullscreenElement, $('#fullBtn').getAttribute('aria-label')]")
        shown = lambda: js("['.ic-in', '.ic-out'].map((q) => getComputedStyle($('#fullBtn ' + q)).display !== 'none')")
        check("full screen is off at first", full() == [False, "Full screen"] and shown() == [True, False], str([full(), shown()]))
        for name in ("listen", "practise", "editor"):
            tab(page, name)
            page.locator("#fullBtn").tap()
            page.wait_for_function("$('#fullBtn').classList.contains('is-full')")
            check(f"{name}: the button under mute turns full screen on", full() == [True, "Leave full screen"] and shown() == [False, True] and falls(page), str([full(), shown()]))
            page.locator("#fullBtn").tap()
            page.wait_for_function("!$('#fullBtn').classList.contains('is-full')")
            check(f"{name}: and off again", full() == [False, "Full screen"] and falls(page), str(full()))
        tab(page, "listen")
        page.locator("#fullBtn").tap()
        page.wait_for_function("!!document.fullscreenElement")
        # Playwright cannot resize a full screen window itself, so the phone is turned through Chrome's own tools
        page.context.new_cdp_session(page).send("Emulation.setDeviceMetricsOverride", {"width": 384, "height": 725, "deviceScaleFactor": 1, "mobile": True})
        page.wait_for_function("!document.body.classList.contains('fall') && !document.fullscreenElement")
        check("turned upright: full screen ends, the button is gone", page.locator("#fullBtn").is_hidden())
        page.set_viewport_size({"width": 384, "height": 725})
        page.set_viewport_size({"width": 725, "height": 336})
        page.wait_for_function("document.body.classList.contains('fall')")
        check("sideways again: the button is back, full screen waits for a tap", page.locator("#fullBtn").is_visible() and full() == [False, "Full screen"], str(full()))
        js("document.documentElement.requestFullscreen = () => Promise.reject(new Error('no')); null")
        page.locator("#fullBtn").tap()
        page.wait_for_selector("#status.warn", state="visible")
        check("when the phone refuses, the app says so", "Full screen did not start" in page.locator("#status").inner_text())
        js("import('./js/ui/messages.js').then((m) => m.setStatus('Fine.'))")
        page.wait_for_selector("#status", state="hidden")

        # ---------- the other tabs and screens ----------
        tab(page, "editor")
        page.wait_for_timeout(200)
        check("the Editor has falling notes too (test_fall_editor.py)", falls(page))
        tab(page, "listen")
        check("back in Listen the notes end at the keys again", falls(page) and js("(async () => (await import('./js/ui/lane-box.js')).lane.head)()") == 0)
        screen(page, "songs")
        s, t = page.locator("#songsScreen").bounding_box(), page.locator("#tabBar").bounding_box()
        check("Songs opens beside the tabs", s["x"] == 0 and s["x"] + s["width"] <= t["x"] and s["height"] == 336, str([s, t]))
        page.locator("#tabListen").tap()
        page.wait_for_timeout(100)
        check("and a tab closes it", page.locator("#songsScreen").is_hidden())
        # a recording made and opened sideways
        tab(page, "practise")
        page.wait_for_function("!!S.mic")
        look = js("[getComputedStyle($('#micLbl')).backgroundColor, getComputedStyle($('#spdBtn')).backgroundColor]")
        check("a listening microphone looks on", look[0] != look[1], str(look))
        js("seek(10); play()")
        page.wait_for_timeout(3500)  # shorter ones are not kept
        js("stop()")
        page.wait_for_function("S.takes.length > 0")
        page.locator("#takeList button").first.evaluate("(b) => b.click()")
        page.wait_for_function("!!S.study")
        page.wait_for_timeout(200)
        lost = js(REACH)
        check("an open take: its bar and buttons in reach", page.locator("#studyClose").is_visible() and lost == [], str(lost))
        page.locator("#takeBtn").tap()
        seen = js(SEEN, "#sndPop")
        check("an open take: its volume is whole, nothing lies on it", seen == [], str(seen))
        page.locator("#takeBtn").tap()
        page.locator("#studyClose").tap()
        check("closing it brings the zoom back", js("!S.study") and near(js("S.win"), win, 0.01), str(js("S.win")))
        page.context.close()

        # ---------- a laptop and a tablet keep the usual page ----------
        for w, h, touch in ((900, 420, False), (1180, 820, True)):
            page = open_app(w, h, touch)
            check(f"{w} × {h}, {'touch' if touch else 'mouse'}: the usual page", not falls(page))
            page.context.close()

        check("no page errors", errors == [], "; ".join(errors[:3]))
        browser.close()
    srv.shutdown()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: " + "; ".join(failed))
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
