"""The set-up guide for a newly separated song (moderator): the steps, what pulses next, each step's buttons,
going on to the next step by itself, hiding and showing the guide, and that members never see it.

Run from the repository folder:  python3 tests/test_setup_guide.py   (needs: pip install playwright)
Made-up songs only. With PRINT=1 it also prints what the screen showed after each step, to compare two versions of the code.
"""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready

# a fresh guide, a fixed beat without beat 1 and a fixed key, so nothing is detected while the test runs
PREPARE = """async (id) => { const s = await libGet(id); s.setup = {}; s.beat = { bpm: 120, offset: 0, auto: false };
  s.musicKey = { tonic: 0, mode: 'major', auto: false }; await libPutRaw(s); }"""

# what the guide shows now
SHOWN = """() => ({
  box: $('#setupBox').hidden, name: $('#setupName').textContent,
  steps: [...document.querySelectorAll('#setupSteps > li')].map(li => [li.className, li.querySelector('.st-n').textContent,
    li.querySelector('.st-head span:last-child').textContent, li.querySelector('.st-body .small').textContent,
    [...li.querySelectorAll('.st-body button')].map(b => b.textContent + (b.className ? ' .' + b.className : '') + (b.dataset.sk ? ' sk=' + b.dataset.sk : ''))]),
  pulse: [...document.querySelectorAll('.setup-pulse')].map(e => e.id || e.tagName + ' ' + e.textContent.trim().slice(0, 30)),
  extra: [$('#gateDoneRow').hidden, $('#tempoOk').hidden, $('#playDone').hidden], fold: $('#edFold').hidden,
  open: ['lyrPanel', 'leadPanel'].map(id => $('#' + id).open), status: $('#status').textContent, setup: S.setup,
})"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    shown = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")
        js(SONG, ["Morning", 0])
        js(SONG, ["Evening", 2])
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        js(PREPARE, ids["Morning"])
        js("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]')")
        stored = lambda: js("(id) => libGet(id).then(s => s.setup)", ids["Morning"])

        def look(step, ms=700):
            wait(ms)
            s = js(SHOWN)
            shown.append([step, s])
            return s

        def step_button(label):
            js("(l) => [...document.querySelectorAll('#setupSteps li.next button')].find(b => b.textContent === l).click()", label)

        # no song open yet
        js("() => $('#setupShow').click()")
        s = look("guide without a song")
        check("the guide needs a song", s["status"] == "Open a song from the library first." and s["box"], s["status"])

        # a new song: the lyrics are there already, so cleaning up is next
        js("(id) => openLibSong(id)", ids["Morning"])
        s = look("open Morning")
        check("the guide shows", not s["box"] and s["name"] == "Morning", str(s["box"]))
        check("six steps, the lyrics done", [x[1] for x in s["steps"]] == ["✓", "2", "3", "4", "5", "6"] and s["steps"][1][0] == "next", str(s["steps"]))
        check("its done button sits next to the slider", s["extra"] == [False, True, True], str(s["extra"]))

        # step 2 with its Done button: the next step comes by itself
        step_button("Done ✓")
        s = look("cleanup done", 1000)
        check("cleanup marked and saved", s["setup"].get("cleanup") is True and stored().get("cleanup") is True, str(stored()))
        check("smooth is next and pulses", s["steps"][2][0] == "next" and "edSmooth" in s["pulse"], str(s["pulse"]))
        check("the editor tools are open for it", not s["fold"])

        step_button("Smooth")
        s = look("smooth", 1000)
        check("smoothing marks its step", s["setup"].get("smooth") is True, str(s["setup"]))

        # tempo: refused without beat 1, then beat 1 here and Tempo is right
        step_button("Tempo is right ✓")
        s = look("tempo without beat 1")
        check("tempo needs beat 1 first", s["status"].startswith("Set beat 1 first") and not s["setup"].get("tempo"), s["status"])
        js("() => seek(0)")
        step_button("Beat 1 here")
        s = look("beat 1 here")
        check("beat 1 set: Tempo is right appears", s["extra"][1] is False and "Beat 1 is set at 0:00.0." in s["steps"][3][3], str(s["steps"][3]))
        js("() => $('#tempoOk').click()")
        s = look("tempo right", 1000)
        check("tempo marked, align is next", s["setup"].get("tempo") is True and s["steps"][4][0] == "next", str(s["setup"]))

        step_button("Align to grid")
        s = look("align", 1000)
        check("aligning marks its step", s["setup"].get("align") is True and s["steps"][5][0] == "next", str(s["setup"]))

        # the last step: Done only when every line has a time
        step_button("Done ✓")
        s = look("all done", 1000)
        check("all done: share it", s["setup"].get("timed") is True and s["steps"][-1][2] == "All set: share it" and "shareMake" in s["pulse"], str(s["steps"][-1]))
        check("…and it is kept with the song", stored() == {"cleanup": True, "smooth": True, "tempo": True, "align": True, "timed": True}, str(stored()))

        # a done step opens and closes with a tap
        js("() => document.querySelector('#setupSteps li.done').click()")
        s = look("tap a done step")
        check("a done step opens with a tap", s["steps"][0][0] == "done next", str(s["steps"][0]))

        # hide and show again
        js("() => $('#setupHide').click()")
        s = look("hide")
        check("hidden, and it says how to get it back", s["box"] and s["status"].startswith("Set-up guide hidden.") and stored().get("hidden") is True, s["status"])
        js("() => $('#setupShow').click()")
        s = look("show")
        check("shown again", not s["box"] and stored().get("hidden") is False and s["open"][1] is True)

        # another song without a guide, then a member's device
        js("(id) => openLibSong(id)", ids["Evening"])
        s = look("a song without a guide")
        check("no guide for a song that has none", s["box"] and s["setup"] is None)
        js("localStorage.setItem('pc-owner-parts', '[]')")
        js("(id) => openLibSong(id)", ids["Morning"])
        s = look("member")
        check("members never see it", s["box"] and s["pulse"] == [] and s["extra"] == [True, True, True], str(s["pulse"]))

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    if os.environ.get("PRINT"):
        print(json.dumps(shown, ensure_ascii=False))
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
