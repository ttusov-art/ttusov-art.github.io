"""The beat grid and the key: finding them, Tap tempo, tempo sections, beat 1, snapping, the key window. Made-up songs only.

Run from the repository folder:  python3 tests/test_beat.py   (needs: pip install playwright)
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready, song

# a minute of singing in C major; the last argument is how many semitones higher
SONG = """async ([name, up]) => { const n = 6000, c = new Float32Array(n).fill(NaN), tune = [48, 52, 55, 48, 50, 52, 53, 55, 57, 59, 60, 48];
  for (let i = 100; i < 5900; i++) c[i] = tune[Math.floor(i / 50) % 12] + up;
  await libPut({ name, part: 'Tenor', created: 1000 + up, dur: 60, sr: 24000, hop: 0.01, t0: 0,
    pcm: new Int16Array(1440000).map((_, i) => (i % 12000 < 3000 ? 9000 : 1500) * Math.sin(i / 20)).buffer,
    contour: c.buffer, lyrics: [{ t: 1, text: 'la la' }, { t: 4, text: 'lu lu' }], backs: [] }); }"""
# taps at these song times, as if the song were playing
TAPS = """(times) => { const was = [S.ctx, S.playing, S.startAt, S.pos0, S.rate]; S.tapT = null;
  Object.assign(S, { playing: true, startAt: 0, pos0: 0, rate: 1 });
  for (const t of times) { S.ctx = { currentTime: t, outputLatency: 0 };
    document.querySelector('#bTap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }
  [S.ctx, S.playing, S.startAt, S.pos0, S.rate] = was; }"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1366, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        page.evaluate(SONG, ["Morning", 0])
        page.evaluate(SONG, ["Evening", 2])
        page.evaluate("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]')")
        ids = page.evaluate("libMeta().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")

        js = page.evaluate
        near = lambda a, b, tol=0.005: a is not None and abs(a - b) < tol
        status = lambda: page.inner_text("#status")
        info = lambda: js("$('#beatInfo').textContent")
        stored = lambda name, field: js("([id, f]) => libGet(id).then(s => s[f] || null)", [ids[name], field])
        hidden = lambda sel: js("(s) => $(s).hidden", sel)

        def press(*sels):
            for s in sels:
                js("(s) => document.querySelector(s).click()", s)

        def at(t):
            js("(t) => { seek(t); }", t)

        def beat(bpm=120, offset=0, **more):
            js("(b) => { S.beat = b; S.dur = 60; S.segShown = -9; S.ncShown = 0; seek(0); }", {"bpm": bpm, "offset": offset, "auto": False, **more})

        def bpm_in(v):
            js("(v) => { const i = $('#bpmIn'); i.value = v; i.dispatchEvent(new Event('change')); }", str(v))

        js("(id) => openLibSong(id)", ids["Morning"])

        # ---------- found by itself after opening ----------
        page.wait_for_function("S.beat && S.mkey", timeout=40000)
        b = js("S.beat")
        check("the beat is found from the voice", near(b["bpm"] % 60 % 30, 0, 0.6) and b["auto"] and b["from"] == "guide voice", str(b))
        check("the beat row says where it comes from", info() == "found from the guide voice", info())
        check("the key is found from the part", js("[S.mkey.tonic, S.mkey.mode, S.mkey.auto]") == [0, "major", True], str(js("S.mkey")))
        check("the key is on the buttons", js("[$('#pracKeyV').textContent, $('#edKey').textContent]") == ["C major", "Key: C major"])
        page.wait_for_timeout(900)
        check("both are saved", stored("Morning", "beat")["bpm"] == b["bpm"] and stored("Morning", "musicKey")["tonic"] == 0)
        day = stored("Morning", "updated")

        # ---------- tempo, half, double, shift ----------
        beat()
        bpm_in(100)
        check("typing a tempo", js("S.beat.bpm") == 100 and js("$('#bpmIn').value") == "100.0" and info() == "adjusted by you", info())
        page.wait_for_timeout(900)
        check("a changed tempo is saved and counts as an edit", stored("Morning", "beat")["bpm"] == 100 and stored("Morning", "updated") > day)
        beat()
        at(10)
        bpm_in(100)
        check("the beat at the playhead stays in place", near(js("S.beat.offset"), 10 % 0.6), str(js("S.beat.offset")))
        bpm_in(500)
        check("a tempo out of range is ignored", js("S.beat.bpm") == 100)
        press("#bDouble")
        check("×2", js("S.beat.bpm") == 200)
        press("#bHalf", "#bHalf")
        check("÷2", js("S.beat.bpm") == 50)
        beat()
        press("#bShiftR", "#bShiftR", "#bShiftL")
        check("▶ and ◀ move the grid", near(js("S.beat.offset"), 0.02), str(js("S.beat.offset")))
        press("#bShiftL", "#bShiftL")
        check("the grid offset stays inside one beat", near(js("S.beat.offset"), 0.48), str(js("S.beat.offset")))

        # ---------- beat 1 and beats per bar ----------
        beat()
        at(4.1)
        press("#bOne")
        check("Beat 1 goes to the nearest beat", js("S.beat.bar") == 4 and "Beat 1 set at 0:04.0" in status(), status())
        check("the button confirms it", "✓ Beat 1 set" in js("$('#bOne').textContent"))
        js("$('#bBpb').value = '3'; $('#bBpb').dispatchEvent(new Event('change'))")
        check("beats per bar", js("S.beat.bpb") == 3 and "Bars of 3" in status(), status())
        page.wait_for_timeout(2700)
        check("the button gets its name back", js("$('#bOne').textContent") == "Beat 1 here")

        # ---------- tempo sections ----------
        beat()
        at(0.5)
        press("#bTempo")
        check("no new tempo right at the start", not js("(S.beat.changes || []).length") and "not right at the start" in status(), status())
        at(20.1)
        press("#bTempo")
        check("a new tempo starts on the nearest beat", js("S.beat.changes") == [{"t": 20, "bpm": 120, "bar": None}], str(js("S.beat.changes")))
        check("now it can be moved and removed", not hidden("#bTempoMove") and not hidden("#bTempoDel"))
        bpm_in(90)
        check("the tempo box changes the section at the playhead", js("[S.beat.bpm, S.beat.changes[0].bpm]") == [120, 90])
        check("the beat row lists the sections", info().startswith("120 BPM, from 0:20 90 BPM"), info())
        at(5)
        check("the tempo box follows the playhead", js("$('#bpmIn').value") == "120.0", js("$('#bpmIn').value"))
        at(40.2)
        press("#bTempo")
        bpm_in(140)
        check("a third section", js("S.beat.changes.map(c => c.bpm)") == [90, 140])
        at(41)
        press("#bTempo")
        check("two tempo changes are not on top of each other", len(js("S.beat.changes")) == 2)
        third = js("S.beat.changes[1].t")
        press("#bShiftR")
        check("▶ in a later section moves its start", near(js("S.beat.changes[1].t"), third + 0.02) and js("S.beat.offset") == 0)
        press("#bShiftL")
        at(30)
        press("#bTempoMove")
        check("Move tempo change here", js("S.beat.changes").__len__() == 2 and js("Math.min(...S.beat.changes.map(c => Math.abs(c.t - 30)))") < 0.7, str(js("S.beat.changes")))
        at(58)
        press("#bTempoDel")
        check("Remove tempo change", len(js("S.beat.changes")) == 1 and "removed" in status(), status())
        page.wait_for_timeout(900)
        check("sections are saved", len(stored("Morning", "beat")["changes"]) == 1)
        press("#bTempoDel")
        page.wait_for_timeout(900)
        check("the last one leaves nothing behind in the song", "changes" not in stored("Morning", "beat"), str(stored("Morning", "beat")))

        # ---------- snapping: the arrow keys walk along the grid ----------
        def walk(key, n):
            out = []
            for _ in range(n):
                page.keyboard.press(key)
                out.append(round(js("S.pos"), 3))
            return out

        js("document.activeElement.blur()")
        beat(120, 0.1, changes=[{"t": 3.3, "bpm": 60, "bar": None}])
        got = walk("ArrowRight", 9)
        check("→ goes beat by beat, the new tempo is a beat too", got == [0.6, 1.1, 1.6, 2.1, 2.6, 3.1, 3.3, 4.3, 5.3], str(got))
        back = walk("ArrowLeft", 2)
        check("← the same way back", back == [4.3, 3.3], str(back))

        # ---------- Tap tempo ----------
        js("S.beat = null; S.ncShown = 0; seek(0)")
        js(TAPS, [2.0, 2.5, 3.0])
        check("three taps are not enough", js("S.beat === null") and "Keep tapping" in status(), status())
        js(TAPS, [2.01, 2.49, 3.0, 3.51, 3.99])
        check("five taps make a grid", near(js("S.beat.bpm"), 120, 1.5) and near(js("S.beat.bar"), 2, 0.02), str(js("S.beat")))
        check("says so", "Tap tempo: 1" in status() and "from 5 taps" in status(), status())
        js(TAPS, [1.9, 3.0, 3.5, 4.0, 4.5, 5.0])
        check("a first tap that is far off is left out", near(js("S.beat.bpm"), 120, 1), str(js("S.beat.bpm")))
        beat(120, 0, changes=[{"t": 20, "bpm": 90, "bar": None}])
        js(TAPS, [24, 25, 26, 27])
        check("taps in a later section change only that one", js("S.beat.bpm") == 120 and near(js("S.beat.changes[0].bpm"), 60) and near(js("S.beat.changes[0].t"), 20), str(js("S.beat")))
        js(TAPS, [2, 2.1, 2.2, 2.3])
        check("a tempo out of range is refused", "out of range" in status() and js("S.beat.bpm") == 120, status())

        # ---------- the tempo picker ----------
        beat(100)
        page.wait_for_timeout(50)
        bpm_in(110)
        page.wait_for_timeout(50)
        check("the speed menu counts in BPM", js("$('#tempo').selectedOptions[0].textContent") == "110 BPM" and js("[...$('#tempo').options].length") == 15)

        # ---------- the key window ----------
        press("#pracKey")  # the key window: Practise's ⋯ menu (3.2.28: no Key button on the graph)
        check("the key window", not hidden("#keyView") and js("$('#kvName').textContent") == "C major" and "A minor" in js("$('#kvRel').textContent"))
        check("its piano: C home, seven notes named twice and C", js("[$('#kvPiano').querySelectorAll('rect.home').length, $('#kvPiano').querySelectorAll('text').length, $('#kvPiano').querySelectorAll('rect').length]") == [3, 15, 25],
              str(js("[$('#kvPiano').querySelectorAll('rect.home').length, $('#kvPiano').querySelectorAll('text').length, $('#kvPiano').querySelectorAll('rect').length]")))
        js("$('#kvSel').value = '7:major'; $('#kvSel').dispatchEvent(new Event('change'))")
        check("showing another key to compare", js("$('#kvName').textContent") == "G major" and "This song: C major" in js("$('#kvFrom').textContent") and js("S.mkey.tonic") == 0)
        day = stored("Morning", "updated")
        press("#kvUse")
        page.wait_for_timeout(300)
        check("Use for this song", js("$('#edKey').textContent") == "Key: G major" and stored("Morning", "musicKey") == {"tonic": 7, "mode": "major", "auto": False} and stored("Morning", "updated") > day)
        check("Find it again is offered", not hidden("#kvAuto") and hidden("#kvUse"))
        press("#kvAuto")
        page.wait_for_function("S.mkey && S.mkey.auto", timeout=30000)
        page.wait_for_timeout(300)
        check("Find it again", js("[S.mkey.tonic, $('#kvName').textContent]") == [0, "C major"] and stored("Morning", "musicKey")["auto"] is True)
        press("#kvPlay")
        page.wait_for_timeout(200)
        check("Play the scale marks the keys", js("S.kvPlaying") and js("$('#kvPiano').querySelectorAll('rect.on').length") == 1)
        press("#kvPlay")
        check("and stops", not js("S.kvPlaying") and js("$('#kvPlay').textContent") == "▶ Play the scale" and js("$('#kvPiano').querySelectorAll('rect.on').length") == 0)
        page.locator("#kvPiano").scroll_into_view_if_needed()
        box = page.locator('#kvPiano rect[data-m="60"]').bounding_box()
        page.mouse.move(box["x"] + 5, box["y"] + box["height"] - 8)
        page.mouse.down()
        check("a key sounds while it is held", js("[...S.kvFingers.values()].map(f => f.m)") == [60])
        page.mouse.move(box["x"] + 5 + box["width"], box["y"] + box["height"] - 8)
        check("sliding goes to the next key", js("[...S.kvFingers.values()].map(f => f.m)") == [62])
        page.mouse.up()
        check("letting go ends it", js("S.kvFingers.size") == 0)
        page.mouse.down()
        page.keyboard.press("Escape")
        check("Esc closes the window and lets go of everything", hidden("#keyView") and js("S.kvFingers.size") == 0)
        page.mouse.up()
        check("no pedal in the key window (3.9.0; the full-screen piano has one)", js("!$('#keyView').textContent.includes('Pedal')"))

        # every window has the look of the main tabs: no framed buttons (css/windows.css, css/piano.css, 3.9.0)
        framed = js("""['#keyView', '#dlgView', '#calView', '#pnoView'].flatMap((id) => {
          const b = document.createElement('button');
          $(id).firstElementChild.append(b);
          const all = [...$(id).querySelectorAll('button:not(.link-btn)')].filter((x) => getComputedStyle(x).borderTopWidth !== '0px').map((x) => id + ' ' + x.id);
          b.remove();
          return all;
        })""")
        check("no framed buttons in the windows", framed == [], str(framed))

        # ---------- bugs found while moving (17/12/2026, fixed in 3.0.13) ----------
        beat(bar=4.0)
        for _ in range(15):
            press("#bShiftR")
        check("▶ takes beat 1 along", near(js("S.beat.bar"), 4.3), str(js("S.beat")))

        js("S.beat = null; S.beatTok++")
        press("#bDetect")
        js(TAPS, [2.0, 2.8, 3.6, 4.4, 5.2])
        page.wait_for_timeout(6000)
        check("a tapped tempo is not overwritten by a search still running", near(js("S.beat.bpm"), 75, 0.5), str(js("S.beat")))

        page.wait_for_timeout(900)
        beat()
        bpm_in(77)
        js("(id) => openLibSong(id)", ids["Morning"])
        check("a tempo changed just before opening a song again is kept", js("S.beat.bpm") == 77, str(js("S.beat")))

        js("localStorage.removeItem('pc-unpub')")
        press("#bDouble")
        check("a changed tempo counts as not published yet", "tempo and beats" in (js("localStorage.getItem('pc-unpub')") or ""), str(js("localStorage.getItem('pc-unpub')")))

        js("S.backBuf = S.guideBuf")  # with a backing the search takes a moment
        press("#pracKey")  # the key window: Practise's ⋯ menu (3.2.28: no Key button on the graph)
        js("$('#kvSel').value = '7:major'; $('#kvSel').dispatchEvent(new Event('change'))")
        press("#kvUse", "#kvAuto")
        js("$('#kvSel').value = '2:minor'; $('#kvSel').dispatchEvent(new Event('change'))")
        press("#kvUse")
        page.wait_for_timeout(2500)
        check("a key you choose is not overwritten by a search still running", js("[S.mkey.tonic, S.mkey.mode, S.mkey.auto]") == [2, "minor", False], str(js("S.mkey")))
        # 3.2.20: a key picked in the list while the search runs stays in the list when the search finishes
        js("() => { $('#kvAuto').hidden = false; $('#kvAuto').click(); $('#kvSel').value = '2:minor'; $('#kvSel').dispatchEvent(new Event('change')); }")
        page.wait_for_function("$('#pracKeyV').textContent !== '…'", timeout=8000)
        page.wait_for_timeout(300)
        check("a key picked while the search runs is not replaced by the found key", js("$('#kvSel').value") == "2:minor" and js("[S.kvKey.tonic, S.kvKey.mode]") == [2, "minor"], str(js("[$('#kvSel').value, S.kvKey, S.mkey]")))
        check("a changed key counts as not published yet", '"key"' in (js("localStorage.getItem('pc-unpub')") or ""), str(js("localStorage.getItem('pc-unpub')")))
        js("S.backBuf = null")
        js("$('#kvAuto').click(); libUpdate(S.cur.libId, { lyrics: [{ t: 2, text: 'saved together' }] })")
        page.wait_for_timeout(600)
        check("a found key and an edit saved at the same moment both stay", stored("Morning", "musicKey")["auto"] and stored("Morning", "lyrics")[0]["text"] == "saved together",
              str([stored("Morning", "musicKey"), stored("Morning", "lyrics")]))
        press("#kvClose")

        page.set_input_files("#guideFile", {"name": "Other.wav", "mimeType": "audio/wav", "buffer": song()})
        page.wait_for_selector("#addLib:not([hidden])", state="attached", timeout=60000)
        check("a song opened from a file does not get the key of the song before", js("S.mkey === null") and js("$('#pracKeyV').textContent") == "–", str(js("S.mkey")))

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
