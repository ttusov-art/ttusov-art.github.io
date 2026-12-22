"""The full-screen piano ("Bigger keys"): keys, zoom, chords, pedal, loop pedal, interval practice. Made-up data only.

Run from the repository folder:  python3 tests/test_piano.py   (needs: pip install playwright)
The sound is set to the plain tone (one oscillator per note), and every oscillator that starts or stops is written
down in window.heard, so the test can check which notes sound and when. A pretend microphone sings a steady G3.
"""
import functools
import math
import struct
import tempfile
import threading
import wave
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from helpers import tab
from test_offline import ROOT, Site, check, failed, ready

SPY = """window.heard = [];
  const start = OscillatorNode.prototype.start, stop = OscillatorNode.prototype.stop;
  OscillatorNode.prototype.start = function (t) {
    if (this.type === 'triangle') {
      this.note = { m: Math.round(69 + 12 * Math.log2(this.frequency.value / 440)), t: t || 0, on: true };
      window.heard.push(this.note);
    }
    return start.apply(this, arguments);
  };
  OscillatorNode.prototype.stop = function () { if (this.note) this.note.on = false; return stop.apply(this, arguments); };"""
D_MAJOR = "S.keySound = 'tone'; S.mkey = { tonic: 2, mode: 'major' };"
G3 = 196.0


def singer():
    """Ten seconds of a steady G3 for the pretend microphone."""
    sr, f = 48000, Path(tempfile.mkdtemp()) / "g3.wav"
    with wave.open(str(f), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        w.writeframes(b"".join(struct.pack("<h", int(12000 * math.sin(2 * math.pi * G3 * i / sr))) for i in range(sr * 10)))
    return f


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                                          f"--use-file-for-fake-audio-capture={singer()}"])
        errors = []

        def open_app(**options):
            page = browser.new_context(permissions=["microphone"], **options).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(SPY)
            page.goto(base)
            ready(page)
            page.evaluate(D_MAJOR)
            return page

        # ---------- laptop: the keys ----------
        page = open_app(viewport={"width": 1366, "height": 768})
        text = page.inner_text
        hidden = lambda sel: page.locator(sel).is_hidden()
        pressed = lambda sel: page.get_attribute(sel, "aria-pressed") == "true"
        heard = lambda: page.evaluate("heard.map(n => n.m)")
        sounding = lambda: page.evaluate("heard.filter(n => n.on).map(n => n.m).sort()")
        lit = lambda cls="on": page.evaluate("c => [...document.querySelectorAll('#pnoKeys rect.' + c)].map(r => +r.dataset.m)", cls)
        shift = lambda: page.evaluate("-new DOMMatrix(getComputedStyle(document.querySelector('#pnoSvg')).transform).m41")

        def spot(m):
            """A point on key m that no black key covers."""
            b = page.locator(f"#pnoKeys rect[data-m='{m}']").bounding_box()
            return b["x"] + b["width"] / 2, b["y"] + b["height"] * 0.9

        def hold(m):
            page.mouse.move(*spot(m))
            page.mouse.down()

        def tap(m):
            hold(m)
            page.wait_for_timeout(60)
            page.mouse.up()

        def forget():
            page.wait_for_timeout(700)
            page.evaluate("heard.length = 0")

        tab(page, "practise")  # Practise: the key is in the ⋯ menu (3.2.26)
        page.locator("#pracMore").click()
        page.locator("#pracKey").click()
        page.locator("#kvBig").click()
        page.wait_for_selector("#pnoSvg")
        check("opens from Bigger keys, named after the key", text("#pnoName") == "D major", text("#pnoName"))
        check("the line on top says what to do", text("#pnoInfo") == "Tap keys to play; drag the strip above to move, − + to zoom.")
        notes = page.evaluate("[...document.querySelectorAll('#pnoKeys rect[data-m]')].map(r => +r.dataset.m).sort((a, b) => a - b)")
        check("all keys from C2 to D7", notes == list(range(36, 99)), str(notes))
        check("the home note is marked", lit("home") and all(m % 12 == 2 for m in lit("home")))
        names = page.evaluate("[...new Set([...document.querySelectorAll('#pnoKeys text:not(.oc)')].map(t => t.textContent))].sort()")
        check("the notes of the key are named", names == ["A", "B", "C♯", "D", "E", "F♯", "G"], str(names))

        wide = lambda: page.evaluate("document.querySelector('#pnoKeys rect[data-m=\\'60\\']').width.baseVal.value + 2")
        w15 = wide()
        page.locator("#pnoZoomOut").click()
        check("− makes the keys bigger and is remembered", wide() > w15 and page.evaluate("localStorage.getItem('pc-pno-view')") == "13")
        page.locator("#pnoZoomIn").click()
        check("+ makes them smaller again", abs(wide() - w15) < 0.1)
        s0 = shift()
        page.locator("#pnoUp").click()
        octave = shift() - s0
        page.locator("#pnoDn").click()
        check("Oct moves seven white keys and back", abs(octave - 7 * w15) < 1 and abs(shift() - s0) < 1, f"{octave}")
        box = page.locator("#pnoMini").bounding_box()
        page.mouse.move(box["x"] + 2, box["y"] + 10)
        page.mouse.down()
        check("the strip moves the keys to the low end", shift() == 0 and page.locator("#pnoDn").is_disabled())
        page.mouse.move(box["x"] + box["width"] - 2, box["y"] + 10, steps=4)
        page.mouse.up()
        check("dragging the strip reaches the high end", page.locator("#pnoUp").is_disabled() and not page.locator("#pnoDn").is_disabled())
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + 10)

        # ---------- playing ----------
        forget()
        hold(62)
        check("a key sounds and lights up while held", sounding() == [62] and lit() == [62], f"{sounding()} {lit()}")
        page.mouse.move(*spot(64))
        check("sliding moves the note to the next key", heard() == [62, 64] and lit() == [64], f"{heard()} {lit()}")
        page.mouse.up()
        page.wait_for_timeout(700)
        check("letting go ends it", sounding() == [] and lit() == [])

        page.locator("#pnoChord").click()
        check("Chord: the button and the line on top say so", pressed("#pnoChord") and text("#pnoInfo").startswith("Chord mode:"))
        forget()
        for m, chord in ((62, [62, 66, 69]), (64, [64, 67, 71]), (73, [73, 76, 79]), (65, [65, 69, 72])):
            x, y = spot(m) if m % 12 != 1 else (page.locator(f"#pnoKeys rect[data-m='{m}']").bounding_box()["x"] + 8, box["y"] + 60)
            page.mouse.move(x, y)
            page.mouse.down()
            check(f"Chord: the triad on {m} in D major", lit() == sorted(chord) or sorted(lit()) == chord, str(lit()))
            page.mouse.up()
            page.wait_for_timeout(50)
        page.locator("#pnoChord").click()

        forget()
        page.locator("#pnoPedal").click()
        check("a quick tap keeps the pedal down", pressed("#pnoPedal"))
        tap(62), tap(64)
        page.wait_for_timeout(700)
        check("with the pedal, notes ring on", sounding() == [62, 64], str(sounding()))
        tap(62)
        page.wait_for_timeout(700)
        check("the same key again restarts it", sounding() == [62, 64] and len(heard()) == 3, str(heard()))
        page.locator("#pnoPedal").click()
        page.wait_for_timeout(700)
        check("pedal up ends them", sounding() == [] and not pressed("#pnoPedal"))
        b = page.locator("#pnoPedal").bounding_box()
        page.mouse.move(b["x"] + 9, b["y"] + 9)
        page.mouse.down()
        page.wait_for_timeout(450)
        was = pressed("#pnoPedal")
        page.mouse.up()
        check("held down, the pedal works only while held", was and not pressed("#pnoPedal"))

        # ---------- loop pedal ----------
        loop = lambda: text("#pnoLoopT")
        forget()
        check("loop: starts empty", loop() == "● Loop" and hidden("#pnoLpx"))
        page.locator("#pnoLoop").click()
        check("loop: waits for the first note", loop() == "Play to start…")
        page.locator("#pnoLoop").click()
        check("loop: a second tap cancels", loop() == "● Loop")
        page.locator("#pnoLoop").click()
        tap(62)
        check("loop: the first note starts it", loop() == "■ Close loop")
        page.wait_for_timeout(300)
        tap(64)
        page.wait_for_timeout(250)
        page.locator("#pnoLoop").click()
        check("loop: closed, it can take a layer", loop() == "● Add layer" and not hidden("#pnoLpx") and "Loop " in text("#pnoInfo"))
        check("loop: nothing to undo yet", page.locator("#pnoLpUndo").is_disabled())
        page.wait_for_function("heard.length >= 8")
        seq = page.evaluate("heard.slice(0, 8)")
        gaps = [seq[i + 2]["t"] - seq[i]["t"] for i in (4, 5)]
        late = seq[2]["t"] - seq[0]["t"] - (seq[6]["t"] - seq[4]["t"])
        check("loop: the first repeat is on time", abs(late) < 0.012, f"{late * 1000:.0f} ms late")
        check("loop: repeats the same notes evenly", [n["m"] for n in seq] == [62, 64] * 4 and abs(gaps[0] - gaps[1]) < 0.005, f"{seq}")
        page.locator("#pnoLoop").click()
        check("loop: adding a layer", loop() == "■ Finish layer")
        tap(69)
        page.locator("#pnoLoop").click()
        page.evaluate("heard.length = 0")
        page.wait_for_timeout(1800)
        check("loop: the new layer plays too", {62, 64, 69} <= set(heard()), str(heard()))
        page.locator("#pnoLpUndo").click()
        page.wait_for_timeout(300)
        page.evaluate("heard.length = 0")
        page.wait_for_timeout(1600)
        check("loop: ↶ takes the layer away", set(heard()) == {62, 64}, str(heard()))
        page.locator("#pnoLpMute").click()
        page.evaluate("heard.length = 0")
        page.wait_for_timeout(1200)
        check("loop: ❚❚ is silent", heard() == [] and "(paused)" in text("#pnoInfo") and text("#pnoLpMute") == "▶")
        page.locator("#pnoLpMute").click()
        page.locator("#pnoLpClear").click()
        check("loop: ✕ clears it", loop() == "● Loop" and hidden("#pnoLpx"))

        # ---------- intervals: Guess ----------
        page.locator("#pnoInts").click()
        check("intervals: the panel opens on Guess", not hidden("#pnoInt") and text("#pnoInt .tabs .sel") == "Guess")
        names = {2: "Major 2nd", 4: "Major 3rd", 5: "Perfect 4th", 7: "Perfect 5th", 12: "Octave"}
        forget()
        page.locator("#intGo").click()
        check("guess: the five choices", page.locator("#pnoInt .ans button").all_inner_texts() == list(names.values()))
        low, high = heard()
        wrong = next(n for d, n in names.items() if d != high - low)
        page.get_by_role("button", name=wrong, exact=True).click()
        check("guess: a wrong answer shows the right one", page.locator("#pnoInt .ans .ok").inner_text() == names[high - low]
              and page.locator("#pnoInt .ans .bad").inner_text() == wrong and "0 of 1 right" in text("#pnoInt"))
        check("guess: both notes are shown on the keys", sorted(lit("cue")) == [low, high], str(lit("cue")))
        check("guess: the miss can be practised", not hidden("#intMiss"))
        page.evaluate("heard.length = 0")
        page.locator("#intMiss").click()
        low2, high2 = heard()
        check("guess: the same interval comes back", high2 - low2 == high - low)
        page.evaluate("heard.length = 0")
        page.get_by_role("button", name=names[high - low], exact=True).click()
        check("guess: a right answer counts", "1 of 2 right" in text("#pnoInt") and "✓" in text("#pnoInt .q"))
        page.wait_for_timeout(1600)
        check("guess: the next question comes by itself", len(heard()) == 2 and text("#pnoInt .q") == "Which interval?")
        page.locator("#intSet").select_option("all")
        page.locator("#intDir").select_option("down")
        page.evaluate("heard.length = 0")
        page.locator("#intGo").click()
        high, low = heard()
        check("guess: all 12, downwards", page.locator("#pnoInt .ans button").count() == 12 and low < high)

        # ---------- intervals: Sing ----------
        page.locator("#intSet").select_option("basic")
        page.locator("#intDir").select_option("up")
        page.get_by_role("button", name="Sing", exact=True).click()
        # always the first choice: the lowest first note and a major 2nd, so the note to sing is the pretend singer's G3
        page.evaluate("S.tM = new Float32Array(S.tM.length).fill(NaN); S.view.lo = 48; S.view.hi = 72; window.chance = Math.random; Math.random = () => 0")
        page.evaluate("heard.length = 0")
        page.locator("#intGo").click()
        check("sing: says what to sing", text("#pnoInt .q") == "Sing a major 2nd up", text("#pnoInt .q"))
        page.wait_for_function("document.querySelector('#pnoInt .q').textContent.startsWith('✓')", timeout=8000)
        check("sing: the right note held long enough counts", text("#pnoInt .q") == "✓ Well sung: major 2nd up (G3)" and heard() == [53], f"{text('#pnoInt .q')} {heard()}")
        page.evaluate("Math.random = window.chance")
        page.keyboard.press("Escape")
        check("Esc closes the panel first and switches its microphone off",
              hidden("#pnoInt") and not hidden("#pnoView") and page.evaluate("S.mic === null"))

        # ---------- closing ----------
        page.keyboard.press("Escape")
        check("Esc: then the piano", hidden("#pnoView") and not hidden("#keyView"))
        page.keyboard.press("Escape")
        check("Esc: then the key window", hidden("#keyView"))
        page.evaluate("void pnoOpen()")
        page.wait_for_selector("#pnoView:not([hidden])")
        page.locator("#pnoLoop").click()
        tap(62)
        page.wait_for_timeout(500)
        page.locator("#pnoLoop").click()
        page.locator("#pnoClose").click()
        forget()
        page.wait_for_timeout(900)
        check("Close ends the loop and every sound", hidden("#pnoView") and heard() == [] and sounding() == [])

        page.evaluate("void pnoOpen()")
        page.locator("#pnoInts").click()
        page.get_by_role("button", name="Guess", exact=True).click()
        page.evaluate("heard.length = 0")
        page.locator("#intGo").click()
        low, high = heard()
        page.get_by_role("button", name=names[high - low], exact=True).click()
        page.locator("#pnoClose").click()
        forget()
        page.wait_for_timeout(1000)
        check("closed right after a right answer: no next question is played", heard() == [], str(heard()))
        # the question for the microphone is still open when the piano is closed
        page.evaluate("""(() => { const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async (c) => { await new Promise(r => setTimeout(r, 600)); return ask(c); }; })()""")
        page.evaluate("void pnoOpen()")
        page.get_by_role("button", name="Sing", exact=True).click()
        page.locator("#intGo").click()
        page.locator("#pnoClose").click()
        page.evaluate("heard.length = 0")
        page.wait_for_timeout(1800)
        check("closed while the microphone starts: it is switched off again", page.evaluate("S.mic === null") and heard() == [], str(heard()))

        # ---------- phone ----------
        page = open_app(**p.devices["Pixel 7"])
        tab(page, "practise")
        page.locator("#pracMore").tap()
        page.locator("#pracKey").tap()
        page.locator("#kvBig").tap()
        page.wait_for_selector("#pnoTurn:not([hidden])", timeout=3000)
        check("phone: upright, it suggests turning the phone", "sideways" in text("#pnoTurn"))
        page.locator("#pnoTurnOk").tap()
        check("phone: OK puts the hint away", hidden("#pnoTurn"))
        page.evaluate("heard.length = 0")
        page.touchscreen.tap(*spot(62))
        check("phone: a finger plays a key", heard() == [62], str(heard()))
        page.locator("#pnoInts").tap()

        def back():
            page.evaluate("history.back()")
            page.wait_for_timeout(350)

        back()
        check("Back: closes the interval panel first", hidden("#pnoInt") and not hidden("#pnoView"))
        back()
        check("Back: then the piano", hidden("#pnoView") and not hidden("#keyView"))
        back()
        check("Back: then the key window", hidden("#keyView") and hidden("#backToast"))

        # ---------- Practise → ⋯ → Intervals (3.12.7) ----------
        whole = """[...document.querySelectorAll('#pnoInt button, #pnoInt select')].filter((b) => { const r = b.getBoundingClientRect(),
            at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(at && b.contains(at)); }).map((b) => b.textContent)"""
        for w, h in ((340, 640), (360, 740), (412, 839), (640, 280), (725, 336), (915, 412)):
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(300)
            page.locator("#pracMore").tap()
            page.locator("#pracInts").tap()
            page.wait_for_timeout(600)  # the hint to turn the phone comes after 0.4 s
            check(f"{w} × {h}: Intervals opens the exercise, no hint over it", not hidden("#pnoInt") and hidden("#pnoTurn") and hidden("#pracMenu") and hidden("#keyView"))
            page.evaluate("heard.length = 0")
            page.locator("#intGo").tap()
            check(f"{w} × {h}: Start plays two notes; every button can be tapped", len(heard()) == 2 and page.evaluate(whole) == [], str([heard(), page.evaluate(whole)]))
            if w == 360:
                page.locator("#intClose").tap()
            else:
                back()
            check(f"{w} × {h}: {'✕' if w == 360 else 'Back'} goes straight back to Practise", hidden("#pnoView") and hidden("#keyView") and hidden("#backToast"))
        # very low screen, the exercise opened inside the piano: the keys fill their room before and after (3.12.7)
        page.set_viewport_size({"width": 640, "height": 280})
        page.evaluate("void pnoOpen()")
        page.wait_for_timeout(300)
        fits = lambda: page.evaluate("Math.abs(document.querySelector('#pnoSvg').getAttribute('height') - document.querySelector('#pnoKeys').clientHeight) < 2")
        page.locator("#pnoInts").tap()
        during = fits()
        back()
        check("the keys are drawn again when the exercise opens and closes", during and fits() and not hidden("#pnoView"))
        back()
        page.evaluate("void pnoOpen()")
        check("the piano opened from the key window has no exercise open", hidden("#pnoInt") and not hidden("#pnoView"))
        back()
        page = open_app(viewport={"width": 1366, "height": 768})
        tab(page, "practise")
        page.locator("#pracMore").click()
        page.locator("#pracInts").click()
        page.evaluate("heard.length = 0")
        page.keyboard.press("Space")
        page.wait_for_timeout(200)
        check("laptop: Space presses Start, not Play", len(heard()) == 2 and not page.evaluate("S.playing"), str(heard()))
        page.keyboard.press("Escape")
        check("laptop: Esc goes straight back to Practise", hidden("#pnoView"))

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
