"""One entry for a whole practice session (3.2.47): a loop going round, a bookmark playthrough, bookmarks in a row, two songs.

Run from the repository folder:  python3 tests/test_sessions.py   (needs: pip install playwright)
Made-up songs on a phone; the pretend microphone sings a steady C3 (window.sing), or nothing (VOICE.gain).
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_takes import FAKE
from helpers import actions, tab
from test_offline import ROOT, Site, check, failed, ready


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(**p.devices["Pixel 7"]).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(FAKE)
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.part = 'Tenor'; S.toneSound = 'tone'")
        for k, name in enumerate(("Morning", "Evening")):
            js(SONG, [name, 2 * k])
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        metas = js("libMeta()")
        press, _, open_song = actions(js, wait, ids)
        # [name, facts] of each entry, newest first
        rows = lambda: js("[...document.querySelectorAll('#takeList .take-open')].map(b => [b.querySelector('b').textContent, b.querySelector('span').textContent])")
        parts = lambda n=-1: js("(n) => S.takes.at(n).parts.map(p => ({ name: p.name, reps: p.reps.length, full: p.reps.filter(r => r.full).length, a: p.last.song0, b: p.last.song1, secs: p.last.data.length / p.last.sr, g: p.reps.map(r => r.g.length) }))", n)
        near = lambda a, b, d: abs(a - b) <= d
        mark = lambda i, n, song, a, b: {"bm": {"id": i, "libId": ids[song], "uid": "", "name": n, "a": a, "b": b, "song": song}, "s": next(m for m in metas if m["id"] == ids[song])}

        def practise(items, **o):
            js("([l, o]) => { void pracStart(l, o); }", [items, o])
            page.wait_for_function("S.playing && S.prac && !S.prac.busy", timeout=15000)

        open_song("Morning")
        tab(page, "practise")
        js("S.delay = 0.08; S.pdelay = 0; $('#takesPanel').open = true")

        # ---------- a loop ----------
        js("S.loop.a = 10; S.loop.b = 12; S.loop.on = true; seek(10)")
        page.tap("#play")
        page.wait_for_function("S.takes.length === 1", timeout=8000)
        check("a loop's first round is an ordinary take", rows()[0][0] == "Take 1", str(rows()))
        page.wait_for_function("S.takes[0].parts && S.takes[0].parts[0].reps.length === 3", timeout=9000)
        page.tap("#play")
        wait(600)
        r, q = rows(), parts()
        check("from the second on: one entry for all rounds", len(r) == 1 and r[0][0] == "Loop 1" and r[0][1].startswith("0:10–0:12 · 3 repeats · ") and r[0][1].endswith("% on pitch"), str(r))
        check("it keeps the last whole round's sound only", q[0]["full"] == 3 and near(q[0]["secs"], 2, 0.15) and near(q[0]["a"], 9.92, 0.03), str(q))
        page.tap("#play")
        wait(700)
        page.tap("#play")
        wait(600)
        check("a new Play is a new run (too short here for a take)", len(rows()) == 1, str(rows()))
        page.tap("#takeList .take-open")
        check("a tap opens it: its last round on the graph, and the summary", js("S.study === S.takes[0].parts[0].last") and page.inner_text("#studyTxt").startswith("Loop, last repeat · 0:09–0:11") and page.locator(".take-ins .ins-row").count() >= 1 and "→" in page.inner_text(".ins-went"), page.inner_text("#studyTxt") + page.inner_text("#takeList"))
        page.tap("#studyClose")
        check("closing it closes the summary too", js("S.study === null") and page.locator(".take-ins").count() == 0)
        js("S.loop.a = S.loop.b = null; S.loop.on = false; $('#loopOn').checked = false")

        # ---------- a playthrough: two bookmarks, the second in another song ----------
        practise([{**mark("a", "One", "Morning", 10, 11.5), "rep": 3}, {**mark("b", "Two", "Evening", 12, 13.5), "rep": 2}], gap=0)
        page.wait_for_function("S.takes.length === 2 && S.takes[1].parts[0].reps.length === 1", timeout=8000)
        page.tap("#play")  # a pause does not end the session
        wait(600)
        page.tap("#play")
        page.wait_for_function("!S.prac", timeout=30000)
        wait(700)
        r, q = rows(), parts()
        check("one entry for the whole playthrough, over two songs", len(r) == 2 and r[0][0] == "Practice 2" and r[0][1].startswith("2 bookmarks · "), str(r))
        check("each bookmark with all its repeats", [x["name"] for x in q] == ["★ One", "★ Two"] and q[0]["full"] >= 2 and q[1]["full"] == 2 and all(n > 20 for n in q[1]["g"]), str(q))
        check("the song changes, the recording stays with its own", js("S.takes[1].parts.map(p => p.song)") == ["Morning", "Evening"])
        page.tap("#takeList .take-open")
        body = page.inner_text(".take-ins")
        check("its summary: all together, then by bookmark", "Pitch" in body and "By bookmark" in body and "★ One" in body and "★ Two" in body and "open that song to listen" in body and js("S.study === null"), body)
        page.locator("#takeList").scroll_into_view_if_needed()
        page.screenshot(path="/tmp/session.png")
        check("only the open song's bookmark has Listen", page.locator(".take-ins button").count() == 1)
        page.tap(".take-ins button")
        page.wait_for_function("S.review", timeout=5000)
        check("Listen plays its last repeat, on the graph", js("S.study === S.takes[1].parts[1].last") and page.inner_text("#studyTxt").startswith("★ Two, last repeat"), page.inner_text("#studyTxt"))
        was = js("S.takes.map(k => k.parts.map(p => p.reps.map(r => r.g[0] ? r.g[0].t : 0)))")
        n0 = js("S.takes[1].parts[1].last.song0")
        js("() => { $('#delay').value = 180; $('#delay').dispatchEvent(new Event('input')); }")
        now = js("S.takes.map(k => k.parts.map(p => p.reps.map(r => r.g[0] ? r.g[0].t : 0)))")
        check("Delay compensation moves every repeat", all(near(a - b, 0.1, 0.002) for x, y in zip(was, now) for u, v in zip(x, y) for a, b in zip(u, v) if a) and near(n0 - js("S.takes[1].parts[1].last.song0"), 0.1, 0.002), f"{was} {now}")
        js("() => { $('#delay').value = 80; $('#delay').dispatchEvent(new Event('input')); }")
        wait(400)
        page.tap("#studyClose")
        check("Close take goes back to the session's summary", js("S.study === null && !S.review") and page.locator(".take-ins").count() == 1)
        page.tap("#takeList .take-open")
        check("a tap on the entry closes it", page.locator(".take-ins").count() == 0)

        # ---------- several in a row, round and round ----------
        open_song("Morning")
        practise([{**mark("a", "One", "Morning", 10, 11), "rep": 1}, {**mark("c", "Three", "Morning", 20, 21), "rep": 1}], round=True)
        page.wait_for_function("S.takes.length === 3 && S.takes[2].parts.length === 2 && S.takes[2].parts[1].reps.length === 2", timeout=20000)
        page.tap("#pracStop")
        wait(600)
        q = parts()
        check("every round counts in one entry", len(rows()) == 3 and rows()[0][0] == "Practice 3" and q[0]["full"] == 2 and q[1]["full"] == 2, f"{rows()} {q}")

        # ---------- as before ----------
        js("S.loop.a = S.loop.b = null; S.loop.on = false; $('#loopOn').checked = false; seek(1)")
        page.tap("#play")
        wait(2200)
        page.tap("#play")
        wait(600)
        check("an ordinary run is still a take", rows()[0][0] == "Take 4" and not js("S.takes.at(-1).parts"), str(rows()))
        tab(page, "listen")
        practise([{**mark("a", "One", "Morning", 10, 11), "rep": 2}])
        page.wait_for_function("!S.prac", timeout=9000)
        wait(600)
        check("Listen records nothing", js("S.takes.length") == 4)

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nEverything passed." if not failed else "\nFailed: " + ", ".join(failed))
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
