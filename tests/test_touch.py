"""Touching the pitch graph: tap, drag, flick, pinch, hold, loop handles, the keys on the left; and mouse and wheel. Made-up songs only.

Run from the repository folder:  python3 tests/test_touch.py   (needs: pip install playwright)
Fingers are real touch events sent through the browser, not calls into the app.
"""
import functools
import threading
import time
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready


class Hand:
    """Fingers on the screen: {number: (x, y)}.
    Each touch carries its own time (the app measures a flick with the events' times, 3.1.14): the steps of a move are
    `wait` ms apart and a quick lift comes right after the last step, even when Chrome was busy in between. A slow
    moment on the test machine can then no longer turn a flick into a slow drag."""
    def __init__(self, page):
        self.page, self.cdp, self.at, self.last = page, page.context.new_cdp_session(page), {}, 0.0

    def send(self, kind, t=None):
        self.last = max(time.time(), self.last + 0.001) if t is None else t
        self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "timestamp": self.last,
                                                   "touchPoints": [{"x": x, "y": y, "id": n} for n, (x, y) in self.at.items()]})

    def down(self, x, y, n=0):
        self.at[n] = (x, y)
        self.send("touchStart")

    def move(self, x, y, n=0, steps=6, wait=16):
        x0, y0 = self.at[n]
        t = max(time.time(), self.last + 0.008)
        for k in range(1, steps + 1):
            self.at[n] = (x0 + (x - x0) * k / steps, y0 + (y - y0) * k / steps)
            self.send("touchMove", t)
            t += max(wait, 8) / 1000
            self.page.wait_for_timeout(wait)

    def up(self, n=0, quick=False):
        """quick: the finger leaves while still moving (a flick), 8 ms after the last step"""
        del self.at[n]
        self.send("touchEnd", self.last + 0.008 if quick else None)
        self.page.wait_for_timeout(30)


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []

        def open_app(**device):
            page = browser.new_context(**device).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://localhost:{srv.server_port}/")
            ready(page)
            page.evaluate(SONG, ["Morning", 0])
            page.evaluate("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]'); libMeta().then(l => openLibSong(l[0].id))")
            page.wait_for_function("S.beat && S.mkey", timeout=40000)
            page.wait_for_timeout(1200)
            page.evaluate("S.beat = { bpm: 120, offset: 0, auto: false }; S.win = 8; S.pdelay = 0; seek(10)")
            box = page.locator("#lane").bounding_box()
            # where a time or a height is on the graph as it stands now: its size differs per tab (3.2.57: an old
            # measurement hit the loop handle by luck, until the Editor's rows moved the graph 7 px)
            now = lambda: page.locator("#lane").bounding_box()
            def x(t):
                b = now()
                return b["x"] + 44 + (b["width"] - 44) * 0.3 + (t - page.evaluate("S.pos")) * (b["width"] - 44) / page.evaluate("S.win")
            def y(part):
                b = now()
                return b["y"] + b["height"] * part
            return page, box, x, y

        # ========== phone ==========
        page, box, x, y = open_app(**p.devices["Pixel 7"])
        js, hand = page.evaluate, Hand(page)
        pps = (box["width"] - 44) / 8
        status = lambda: page.inner_text("#status")
        near = lambda a, b, tol=0.05: a is not None and abs(a - b) <= tol

        def tap(px, py):
            hand.down(px, py)
            page.wait_for_timeout(40)
            hand.up()

        def reset():
            js("stop(); S.glide = null; S.loop.a = S.loop.b = null; S.loop.on = false; S.win = 8; seek(10); window.scrollTo(0, 0)")

        tap(x(11), y(0.3))
        page.wait_for_timeout(150)
        check("a tap plays", js("S.playing"))
        tap(box["x"] + 250, y(0.3))
        check("a tap pauses", not js("S.playing"))

        reset()
        hand.down(box["x"] + 250, y(0.3))
        hand.move(box["x"] + 250 - 2 * pps, y(0.3), steps=10)
        page.wait_for_timeout(150)  # stands still before letting go: no flick
        hand.up()
        check("dragging left moves on in the song", near(js("S.pos"), 12, 0.15), str(js("S.pos")))
        check("and stays paused, without gliding", not js("S.playing || !!S.glide"))

        js("seek(20); play()")
        page.wait_for_timeout(200)
        hand.down(box["x"] + 250, y(0.3))
        hand.move(box["x"] + 250 + 2 * pps, y(0.3), steps=10)
        stood = not js("S.playing")
        page.wait_for_timeout(150)
        hand.up()
        page.wait_for_timeout(100)
        check("dragging while playing: waits, then plays on from there", stood and js("S.playing") and 17.5 < js("songTime()") < 19.5, str(js("songTime()")))

        reset()
        hand.down(box["x"] + 370, y(0.3))
        hand.move(box["x"] + 90, y(0.3), steps=4, wait=16)   # 280 px in about 50 ms
        hand.up(quick=True)
        gliding, p1 = js("!!S.glide"), js("S.pos")
        page.wait_for_timeout(300)
        p2 = js("S.pos")
        page.wait_for_timeout(2200)
        check("a flick glides on and comes to rest", gliding and p2 > p1 + 0.3 and not js("!!S.glide"), str([gliding, p1, p2]))

        # a tap that catches the flick only stops the movement (3.16.3)
        def flick():
            hand.down(box["x"] + 370, y(0.3))
            hand.move(box["x"] + 90, y(0.3), steps=4, wait=16)
            hand.up(quick=True)
            page.wait_for_timeout(60)
            return js("!!S.glide")

        reset()
        moving = flick()
        tap(box["x"] + 250, y(0.3))
        at = js("S.pos")
        page.wait_for_timeout(300)
        check("a tap catches a flick: it stops there and stays paused", moving and not js("S.playing || !!S.glide") and js("S.pos") == at, str([moving, at, js("S.pos")]))
        tap(box["x"] + 250, y(0.3))
        page.wait_for_timeout(100)
        check("the next tap plays as usual", js("S.playing"))
        moving = flick()
        hand.down(box["x"] + 250, y(0.3))
        page.wait_for_timeout(700)   # longer than the hold that sets a loop
        held = js("[S.playing, !!S.glide, S.loop.a]")
        at = js("S.pos")
        hand.up()
        page.wait_for_timeout(200)
        check("caught while the song was playing: still under the finger, no loop, then it plays on from there",
              moving and held == [False, False, None] and js("S.playing") and at - 0.3 < js("songTime()") < at + 1, str([moving, held, at, js("songTime()")]))
        reset()   # from the start again: two flicks must not reach the end of the song
        js("seek(1); play()")
        page.wait_for_timeout(200)
        moving = flick()
        moving2 = flick()
        page.wait_for_timeout(2600)
        check("a second flick on top of the first still plays on afterwards", moving and moving2 and js("S.playing"), str([moving, moving2, js("[S.pos, S.dur]")]))
        reset()
        flick()
        hand.down(box["x"] + 100, y(0.3))
        a = js("S.pos")
        hand.move(box["x"] + 100 + pps, y(0.3), steps=10)
        page.wait_for_timeout(150)
        hand.up()
        check("a caught flick can be dragged on", near(js("S.pos"), a - 1, 0.15) and not js("S.playing"), str([a, js("S.pos")]))

        # the same flick while the page is busy for 300 ms (a phone drawing or decoding): the touches wait in a queue
        reset()
        js("setTimeout(() => { const t = performance.now(); while (performance.now() - t < 300) {} }, 0)")
        hand.down(box["x"] + 370, y(0.3))
        hand.move(box["x"] + 90, y(0.3), steps=4, wait=16)
        hand.up(quick=True)
        page.wait_for_timeout(2600)
        drag_end = 10 + 280 * js("S.win") / (box["width"] - 44)   # where the drag alone leaves the playhead
        rest = js("S.pos")
        check("a flick still glides when the phone is busy", rest > drag_end + 0.3 and not js("!!S.glide"), str([round(drag_end, 2), rest]))

        reset()
        # since 3.2.2 a tab fits the screen, so there is little to scroll: a made-up block makes the page longer.
        # It goes in the end tip (shown for the moment), which may scroll below the graph, so the graph keeps its size.
        # (3.2.14: the row under the status line is hidden in Listen unless the end tip shows.)
        js("$('#endTip').hidden = false; $('#endTip').insertAdjacentHTML('beforeend', '<div id=testSpacer style=height:1200px></div>')")
        page.wait_for_timeout(300)
        js("scrollTo(0, 0)")
        box = page.locator("#lane").bounding_box()
        hand.down(box["x"] + 250, y(0.7))
        hand.move(box["x"] + 252, y(0.7) - 150, steps=10)
        page.wait_for_timeout(150)
        hand.up()
        check("dragging up scrolls the page, not the song", js("scrollY") > 80 and js("S.pos") == 10, str(js("[scrollY, S.pos]")))
        js("scrollTo(0, 0)")
        # the finger's steps all at once in the page, so a slow test machine cannot make the flick look slow
        js("""([x, y]) => { const c = document.querySelector('#lane'), ev = (type, dy) => c.dispatchEvent(new PointerEvent(type,
            { pointerId: 9, pointerType: 'touch', clientX: x, clientY: y - dy, screenX: x, screenY: y - dy, bubbles: true, cancelable: true, isPrimary: true }));
            c.setPointerCapture = () => {}; ev('pointerdown', 0); const t = performance.now();
            for (const k of [1, 2, 3, 4]) { while (performance.now() - t < k * 12) {} ev('pointermove', k * 30); } ev('pointerup', 120); delete c.setPointerCapture; }""",
           [box["x"] + 250, y(0.8)])
        y1 = js("scrollY")
        page.wait_for_timeout(60)
        y2 = js("scrollY")
        hit = js("([x, y]) => { window.hits = []; window.addEventListener('pointerdown', (e) => hits.push(e.target.id), { capture: true, once: true }); return document.elementFromPoint(x, y)?.id; }",
                 [box["x"] + 250, box["y"] + 40])
        tap(box["x"] + 250, box["y"] + 40)   # high up on the graph's old place: the graph moves up under the finger
        y3 = js("scrollY")
        page.wait_for_timeout(200)
        got = [y1, y2, y3, js("scrollY"), hit, js("hits[0]"), js("S.playing")]
        check("a tap that catches the scrolling page does not start the song", y2 > y1 and got[3] == y3 and got[5] == "lane" and not got[6], str(got))
        js("document.getElementById('testSpacer').remove(); $('#endTip').hidden = true; scrollTo(0, 0)")
        page.wait_for_timeout(300)

        # ---------- two fingers ----------
        reset()
        page.wait_for_timeout(100)
        hand.down(box["x"] + 180, y(0.3))
        hand.down(box["x"] + 240, y(0.3), 1)
        hand.move(box["x"] + 300, y(0.3), 1)
        mid = js("S.win")
        hand.up(1)
        hand.up()
        check("fingers apart zooms in", near(mid, 4, 0.1) and not js("S.playing"), str(mid))
        check("the zoom is remembered", near(float(js("localStorage.getItem('pc-win')")), 4, 0.1))

        # ---------- hold: the loop ----------
        reset()
        for t in (11, 13):
            hand.down(x(t) + 3, y(0.3))
            page.wait_for_timeout(700)
            hand.up()
        check("hold twice: a loop on the beats", js("[S.loop.a, S.loop.b, S.loop.on]") == [11, 13, True], str(js("[S.loop.a, S.loop.b, S.loop.on]")))
        hand.down(x(13), y(0.5))
        hand.move(x(14) + 3, y(0.5))
        hand.up()
        check("the handle B moves the end, on the beat", js("[S.loop.a, S.loop.b]") == [11, 14] and "Loop 0:11.0 – 0:14.0" in status(), status())
        hand.down(x(14), y(0.5))
        hand.move(box["x"] + box["width"] - 4, y(0.5))
        page.wait_for_timeout(700)
        hand.up()
        check("held at the edge the graph moves along", js("S.pos") > 10.5 and js("S.loop.b") > 16, str(js("[S.pos, S.loop.b]")))
        js("seek(10)")
        hand.down(x(12), y(0.25))
        page.wait_for_timeout(700)
        hand.up()
        check("hold inside the loop clears it", js("[S.loop.a, S.loop.b]") == [None, None] and "Loop cleared" in status(), status())

        # ---------- the keys on the left ----------
        row = lambda m: js("(m) => { const h = $('#lane').clientHeight, r = (h - 8) / (S.view.hi - S.view.lo + 1); return 4 + (S.view.hi + 0.5 - m) * r; }", m) + box["y"]
        # the finger hides the key, so a label above it, to the right of the keys, names the note (3.2.44)
        tip = lambda m: js("""([x, y]) => { const c = $('#lane'), k = c.width / c.clientWidth,
            d = c.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data;
            return [d[0], d[1], d[2]].join(); }""", [44 + 28 + 8, max(8, row(m) - box["y"] - 78) + 22])
        empty = tip(52)
        hand.down(box["x"] + 20, row(52))
        check("a key sounds while held", js("S.kbNote") == 52 and js("!!S.key"))
        accent = tip(52)
        check("a label beside the finger shows the note", accent != empty, str([empty, accent]))
        page.screenshot(path="/tmp/tip-mid.png")
        top = js("S.view.hi")
        hand.move(box["x"] + 20, row(top), steps=8)
        page.screenshot(path="/tmp/tip-top.png")
        check("also for the highest key", js("S.kbNote") == top and tip(top) == accent, str([js("S.kbNote"), tip(top)]))
        hand.move(box["x"] + 20, row(55), steps=8)
        check("sliding plays the keys you pass", js("S.kbNote") == 55, str(js("S.kbNote")))
        hand.up()
        check("and stops", js("S.kbNote === null && S.key === null"))
        check("and the label goes with the finger", tip(55) != accent and tip(top) != accent)
        span = js("S.view.hi - S.view.lo")
        hand.down(box["x"] + 20, y(0.4))
        hand.down(box["x"] + 20, y(0.6), 1)
        hand.move(box["x"] + 20, y(0.8), 1)
        hand.up(1)
        hand.up()
        got = js("S.view.hi - S.view.lo")
        check("two fingers on the keys: fewer, bigger rows", got < span and js("S.viewManual") is True, str([span, got]))
        page.wait_for_timeout(900)
        check("the range is kept with the song", js("libGet(S.cur.libId).then(s => s.view && s.view.hi - s.view.lo)") == got)
        page.locator("#kbAuto").click()
        check("Auto brings the range back", js("S.view.hi - S.view.lo") == span and not js("S.viewManual"))
        page.wait_for_timeout(600)

        # ---------- the editor ----------
        js("S.edSnap = null; $('#editBtn').click(); seek(10); window.scrollTo(0, 0)")
        page.wait_for_timeout(700)
        box = page.locator("#lane").bounding_box()
        hand.down(x(12) + 8, row(52))
        page.wait_for_timeout(700)
        one = js("[S.sel.a, S.sel.b]")
        hand.move(x(13) + 8, row(52))
        hand.up()
        sel = js("[S.sel.a, S.sel.b]")
        check("hold selects a piece of the beat, dragging on takes in more", one[0] == 12 and 0 < one[1] - one[0] <= 0.5 and sel[0] == 12 and 13 < sel[1] <= 13.5, str([one, sel]))
        hand.down(x(sel[0]), row(60))
        hand.move(x(11), row(60))
        hand.up()
        check("the edge of the selection can be moved", js("S.sel.a") == 11 and js("S.sel.b") == sel[1], str(js("S.sel")))
        tap(box["x"] + 20, row(57))
        check("a key fills the selection with its note", js("[S.tM[1150], S.tM[1250]]") == [57, 57], str(js("[S.tM[1150], S.tM[1250]]")))
        hand.down(x(12), row(60))
        page.wait_for_timeout(700)
        hand.up()
        check("hold inside the selection clears it", js("S.sel === null"))
        js("S.lyrics = [{ t: 11, text: 'one' }, { t: 14, text: 'two' }]; draw()")
        hand.down(x(11) + 8, box["y"] + 10)
        hand.move(x(12) + 8, box["y"] + 10)
        hand.up()
        check("a lyric label can be dragged to its place", js("S.lyrics[0].t") == 12 and "moved to 0:12.0" in status(), str([js("S.lyrics[0].t"), status()]))
        js("$('#edUndo').click()")
        check("and Undo takes it back", js("S.lyrics[0].t") == 11, str(js("S.lyrics[0].t")))
        js("$('#edUndo').click(); S.sel = null")
        # without a selection a key changes the whole note on the orange line (3.15.0: upright too); the question about repeats moves nothing
        js("S.lyrics = [{ t: 9, text: 'la la' }, { t: 15, text: 'La la!' }, { t: 21, text: 'other' }]; S.undo = []; S.repSeen = null; seek(10.2); window.scrollTo(0, 0)")
        page.wait_for_timeout(300)
        note = lambda t: js("(t) => S.tM[Math.round(t * 100)]", t)
        was, low, high = note(10.2), note(9.8), note(10.7)
        box = page.locator("#lane").bounding_box()
        tap(box["x"] + 20, row(was + 2))
        check("editing: a key changes the whole note on the orange line, only that one", [note(10.05), note(10.45), note(9.8), note(10.7)] == [was + 2, was + 2, low, high], str([was, note(10.05), note(10.45), low, note(9.8), high, note(10.7)]))
        page.wait_for_selector("#repOffer:not([hidden])", timeout=4000)
        page.wait_for_timeout(300)
        offer, now_box = page.locator("#repOffer").bounding_box(), page.locator("#lane").bounding_box()
        check("the question about repeats lies on the graph: nothing moves, the keys stay free", now_box == box and offer["x"] >= box["x"] + 44 and offer["y"] + offer["height"] <= box["y"] + box["height"], str([box, now_box, offer]))
        note_y = row(was + 2)
        check("and the note you changed is not under it", not offer["y"] < note_y < offer["y"] + offer["height"], str([note_y, offer]))
        js("S.sel = { a: 10, b: 10.5, m: 60 }; updateSelInfo(); draw()")
        hidden = js("""[...document.querySelectorAll('#edOver button')].filter((b) => { const r = b.getBoundingClientRect(); if (!r.width) return false;
            const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !b.contains(at); }).map((b) => b.id)""")
        check("with a selection it covers no note tool", hidden == [], str(hidden))
        js("S.sel = null; updateSelInfo(); draw()")
        tap(box["x"] + 20, row(was + 3))
        check("so the next key you try is the right one", note(10.2) == was + 3 and js("S.undo.length") == 1, str([was, note(10.2)]))
        js("$('#edUndo').click()")
        check("one Undo brings the note back", note(10.2) == was and js("$('#repOffer').hidden"), str(note(10.2)))
        js("S.sel = null; S.edSnap = null; $('#editBtn').click()")
        page.wait_for_timeout(700)
        tap(box["x"] + 20, row(was + 2))
        check("without editing a key only sounds", note(10.2) == was)

        # ---------- bugs found while moving (17/12/2026, fixed in 3.0.15) ----------
        box = page.locator("#lane").bounding_box()
        reset()
        box = page.locator("#lane").bounding_box()
        js("play()")
        page.wait_for_timeout(200)
        hand.down(box["x"] + 200, y(0.3))
        hand.move(box["x"] + 215, y(0.3), steps=3)
        hand.down(box["x"] + 260, y(0.3), 1)
        hand.move(box["x"] + 320, y(0.3), 1)
        hand.up(1)
        hand.up()
        page.wait_for_timeout(150)
        check("zooming while a song plays does not leave it paused", js("S.playing"))

        reset()
        js("S.loop.a = 11; S.loop.b = 13; S.loop.on = true; draw()")
        hand.down(x(13), y(0.5))
        hand.move(x(14), y(0.5))
        hand.down(box["x"] + 120, y(0.2), 1)
        hand.move(box["x"] + 150, y(0.2), 1)
        hand.move(x(12.5), y(0.5))
        hand.up(1)
        hand.up()
        check("a second finger does not take the loop handle away", js("[S.loop.a, S.loop.b, S.pos, S.playing]") == [11, 12.5, 10, False], str(js("[S.loop.a, S.loop.b, S.pos, S.playing]")))

        reset()
        js("S.viewManual = false")
        page.mouse.move(box["x"] + 20, y(0.5))
        page.mouse.wheel(0, 120)
        page.wait_for_timeout(60)
        want = js("[S.view.lo, S.view.hi]")
        js("openLibSong(S.cur.libId)")
        check("a note range changed just before opening the song again is kept", js("[S.view.lo, S.view.hi]") == want and js("S.viewManual"), str([want, js("[S.view.lo, S.view.hi]")]))

        # ========== laptop ==========
        page, box, x, y = open_app(viewport={"width": 1366, "height": 900})
        js = page.evaluate
        page.mouse.click(x(12), y(0.3))
        page.wait_for_timeout(100)
        check("mouse: a click plays", js("S.playing"))
        page.mouse.click(box["x"] + 500, y(0.3))
        check("a click pauses", not js("S.playing"))
        js("seek(10)")
        pps = (box["width"] - 44) / 8
        page.mouse.move(box["x"] + 600, y(0.3))
        page.mouse.down()
        page.mouse.move(box["x"] + 600 - 2 * pps, y(0.3), steps=5)
        page.mouse.up()
        check("a mouse drag stops where you let go", near(js("S.pos"), 12, 0.02) and not js("!!S.glide"), str(js("S.pos")))
        js("seek(10)")
        page.mouse.move(box["x"] + 600, y(0.3))
        page.mouse.wheel(0, 200)
        page.wait_for_timeout(60)
        check("the wheel zooms", js("S.win") > 9, str(js("S.win")))
        js("S.win = 8; draw()")
        page.mouse.wheel(240, 0)
        page.wait_for_timeout(60)
        check("sideways it moves along", near(js("S.pos"), 10 + 240 / pps, 0.05), str(js("S.pos")))
        js("seek(10)")
        lo = js("S.view.lo")
        page.mouse.move(box["x"] + 20, y(0.5))
        page.mouse.wheel(0, 60)
        page.wait_for_timeout(60)
        check("over the keys it moves the range", js("S.view.lo") == lo - 1, str([lo, js("S.view.lo")]))

        js("S.edSnap = null; $('#editBtn').click(); seek(10); window.scrollTo(0, 0)")
        page.wait_for_timeout(700)
        box = page.locator("#lane").bounding_box()
        page.mouse.move(x(11) + 2, y(0.5))
        page.mouse.down(button="right")
        page.mouse.move(x(13) + 2, y(0.5), steps=4)
        page.mouse.up(button="right")
        check("editor: a right-drag selects", js("[S.sel.a, S.sel.b]") == [11, 13], str(js("S.sel")))
        page.mouse.click(x(14.1), y(0.5), button="right")
        check("a right-click selects one beat line", js("S.sel.a") == 14 and 14 < js("S.sel.b") <= 14.5, str(js("S.sel")))
        js("S.sel = null; updateSelInfo(); seek(10.2)")
        page.wait_for_timeout(200)
        note = lambda t: js("(t) => S.tM[Math.round(t * 100)]", t)
        was, box = note(10.2), page.locator("#lane").bounding_box()
        page.mouse.click(box["x"] + 20, js("([m, t, h]) => t + 4 + (S.view.hi + 0.5 - m) * (h - 8) / (S.view.hi - S.view.lo + 1)", [was - 2, box["y"], box["height"]]))
        check("laptop: a click on a key changes the whole note on the orange line", [note(10.05), note(10.45)] == [was - 2] * 2, str([was, note(10.05), note(10.45)]))
        js("$('#edUndo').click()")
        n = len(errors)
        page.mouse.move(x(11) + 2, y(0.5))
        page.mouse.down(button="right")
        page.mouse.move(x(12) + 2, y(0.5), steps=2)
        page.keyboard.press("Escape")
        page.mouse.move(x(13) + 2, y(0.5), steps=2)
        page.mouse.up(button="right")
        check("Esc during a right-drag causes no error", len(errors) == n and js("S.sel === null"), str([errors[n:], js("S.sel")]))
        del errors[n:]

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
