"""Voice recording: takes, listening back, voice timing, saving; the delay settings and the "Measure delay" window.

Run from the repository folder:  python3 tests/test_takes.py   (needs: pip install playwright)
Made-up songs; the microphone is a pretend one that sings a steady C3 and claps when claps() is called.
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from helpers import actions, tab
from test_offline import ROOT, Site, check, failed, ready

FAKE = """(() => {
  const md = navigator.mediaDevices; window.micWait = 0; window.sing = 130.81;
  md.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'phone', label: 'Speakerphone' }];
  md.getUserMedia = async () => {
    if (window.micWait) await new Promise((r) => setTimeout(r, window.micWait));
    const c = S.ctx, out = c.createMediaStreamDestination(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = window.sing; g.gain.value = window.sing ? 0.3 : 0; o.connect(g).connect(out); o.start();
    window.MIC = out; window.VOICE = g;
    const t = out.stream.getAudioTracks()[0]; t.getSettings = () => ({ deviceId: 'phone' });
    return out.stream;
  };
  // claps into the pretend microphone, `late` seconds after each of the 15 notes of a running measurement
  window.claps = (late) => { const c = S.ctx, t0 = S.cal.from + 0.5; VOICE.gain.value = 0;
    for (let k = 0; k < 15; k++) { const b = c.createBuffer(1, 960, 48000), d = b.getChannelData(0); for (let i = 0; i < 960; i++) d[i] = (i % 2 ? 0.8 : -0.8) * Math.exp(-i / 150);
      const s = c.createBufferSource(); s.buffer = b; s.connect(MIC); s.start(t0 + k * 0.75 + late); CLAPS.push(s); } };
  window.CLAPS = []; window.noClaps = () => CLAPS.splice(0).forEach((s) => s.stop());
  // which sounds are started and stopped
  window.STARTED = []; const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer.duration > 1.4 && !this.loop) STARTED.push(this); this.on = true; this.addEventListener('ended', () => { this.on = false; }); return st.apply(this, a); };
  AudioBufferSourceNode.prototype.stop = function (...a) { this.on = false; return sp.apply(this, a); };
})()"""
SOUNDING = "STARTED.filter(s => s.on).length"


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}, accept_downloads=True).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(FAKE)
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.part = 'Tenor'; S.toneSound = 'tone'")
        for k, name in enumerate(("Morning", "Evening")):
            js(SONG, [name, 2 * k])
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        status = lambda: page.inner_text("#status")
        takes = lambda: js("S.takes.map(k => ({ no: k.no, a: k.song0, b: k.song1, rate: k.rate, score: Math.round(100 * k.pts.filter(p => p.c === 'good').length / Math.max(1, k.pts.filter(p => p.c).length)), n: k.data.length / k.sr, song: k.song }))")
        # each take is one button: [name, facts, can be opened]
        rows = lambda: js("[...document.querySelectorAll('#takeList .take-open')].map(b => [b.querySelector('b').textContent, b.querySelector('span').textContent, !b.disabled])")
        text = lambda sel: js("(s) => $(s).textContent", sel)
        near = lambda a, b, d: abs(a - b) <= d

        press, _, open_song = actions(js, wait, ids)

        def open_take(row):
            js("(r) => document.querySelectorAll('#takeList .take-open')[r].click()", row)

        def listen(row):
            """open the take (if it is not open yet) and press Play"""
            if js("(r) => document.querySelectorAll('#takeList .take-open')[r].getAttribute('aria-pressed')", row) != "true":
                open_take(row)
            press("#play")

        def sing(at, secs):
            js("(t) => seek(t)", at)
            press("#play")
            page.wait_for_function("S.playing")
            wait(int(secs * 1000))
            press("#play")
            wait(600)

        def slide(sel, v):
            js("([s, v]) => { $(s).value = v; $(s).dispatchEvent(new Event('input')); }", [sel, v])

        open_song("Morning")
        tab(page, "practise")  # Play records only in Practise (3.2.33)
        js("S.delay = 0.08; S.pdelay = 0")
        # ---------- recording ----------
        sing(1.0, 0.8)
        check("under a second and a half: no recording", takes() == [] and js("$('#takesPanel').hidden"), str(takes()))
        sing(1.0, 2.5)
        k = (takes() or [{}])[0]
        check("a take with its place in the song", len(takes()) == 1 and near(k["a"], 0.92, 0.02) and near(k["b"] - k["a"], k["n"], 0.12) and k["n"] > 2.2 and k["song"] == "Morning", str(k))
        check("its line in the list", rows()[0][0] == "Take 1" and rows()[0][1].startswith("0:00–0:0") and "on pitch" in rows()[0][1] and rows()[0][2] and js("$('#takeList').querySelectorAll('button').length") == 1, str(rows()))
        check("the panel counts", js("$('#takeCount').textContent") == "(1)" and not js("$('#takesPanel').hidden"))
        check("the recorded sound is there", js("Math.max(...S.takes[0].data.slice(4800, 9600))") > 0.2)
        check("in Practise Play says Sing and record (3.2.33)", js("$('#play').getAttribute('aria-label')") == "Sing and record" and js("$('#play').classList.contains('rec')"))
        # Play in the lyrics sheet mirrors it: the red dot in Practise, the square while recording, neither in Listen (3.2.53)
        both = lambda: js("['#play', '#sheetPlay'].map(s => { const b = $(s), d = getComputedStyle(b, '::before'); return [b.getAttribute('aria-label'), b.classList.contains('rec'), d.content !== 'none' && d.backgroundColor, b.querySelector('svg').innerHTML]; })")
        a, b = both()
        check("the sheet's Play is the same button in Practise", a == b and b[0] == "Sing and record" and b[2] == "rgb(224, 54, 44)", str([a, b]))
        press("#sheetPlay")
        page.wait_for_function("S.playing")
        a, b = both()
        check("and while it records", a == b and b[0] == "Stop recording" and "<rect" in b[3], str([a, b]))
        press("#sheetPlay")
        wait(600)
        tab(page, "listen")
        a, b = both()
        check("in Listen it is a plain Play", a == b and b[:3] == ["Play", False, False], str([a, b]))
        sing(1.0, 2)
        check("in Listen nothing is recorded", len(takes()) == 1)
        tab(page, "practise")
        # a loop that goes round is one entry since 3.2.47: tests/test_sessions.py
        sing(10, 2)
        sing(10, 2)
        check("every run is a take", len(takes()) == 3 and near(takes()[1]["a"], takes()[2]["a"], 0.03), str(takes()))

        # ---------- studying a take on the graph (3.2.29): it opens, Play plays it, the view stays inside it ----------
        win0 = js("S.win")
        open_take(2)  # the oldest, take 1 (newest first)
        k1 = takes()[0]
        st = js("({ no: S.study && S.study.no, bar: !$('#studyBar').hidden, txt: $('#studyTxt').textContent, win: S.win, pos: S.pos, playing: S.playing || !!S.review, pressed: document.querySelectorAll('#takeList .take-open')[2].getAttribute('aria-pressed'), pts: S.study && S.study.pts.length })")
        check("a tap opens the take on the graph: paused, at its start, its line there, marked in the list", st["no"] == 1 and st["bar"] and st["txt"].startswith("Take 1 · 0:00–") and not st["playing"] and near(st["pos"], max(0, k1["a"]), 0.001) and st["pressed"] == "true" and st["pts"] > 20, str(st))
        check("the whole take fits after the playhead", near(st["win"], max(2, (k1["b"] - max(0, k1["a"])) / 0.7 * 1.04), 0.01), f"{st['win']} {k1}")
        # 3.2.34: only what looking at a take needs
        gone = js("['#prevSong', '#nextSong', '#pracMore', '#secBtn', '#spdBtn', '#micLbl', '#toneBtn', '#metBtn'].filter(s => $(s).getClientRects().length)")
        stay = js("['#play', '#restart', '#guideBtn', '#backBtn', '#studyClose'].filter(s => !$(s).getClientRects().length)")
        check("an open take hides the song's own controls and keeps Play, Start over, Voice, Backing, Close take", not gone and not stay, f"{gone} {stay}")
        js("seek(30)")
        press("#restart")
        check("Start over goes to the take's start", near(js("S.pos"), max(0, k1["a"]), 0.001) and js("$('#restart').getAttribute('aria-label')") == "Back to the start of the take", str(js("S.pos")))
        js("seek(30)")
        check("the playhead cannot leave the take: not after its end", near(js("S.pos"), k1["b"], 0.001), str(js("S.pos")))
        for _ in range(10):  # a beat each
            page.keyboard.press("ArrowLeft")
        check("nor before its start (arrow keys)", near(js("S.pos"), max(0, k1["a"]), 0.001), str(js("S.pos")))
        js("(() => { window.TO_TAKE = 0; const o = AudioNode.prototype.connect; AudioNode.prototype.connect = function (d, ...r) { if (d && d === S.gTake) window.TO_TAKE++; return o.call(this, d, ...r); }; })()")
        press("#play")
        wait(400)
        check("Play plays the take with the part's voice (no backing loaded): two sounds, Stop listening", js(SOUNDING) == 2 and js("S.review && S.review.take.no") == 1 and js("$('#play').getAttribute('aria-label')") == "Stop listening" and "Playing take 1" in status(), f"{js(SOUNDING)} {status()}")
        check("the song time runs inside the take", near(js("songTime()"), max(0, k1["a"]) + 0.4, 0.3), str(js("songTime()")))
        # 3.2.42: real clicks, so a hidden pop-up fails (3.2.37 hid it while a take is open, and pressing through code did not notice)
        page.click("#guideBtn")
        check("with a take open, Voice opens its pop-up, visible", js("$('#sndPop').getClientRects().length > 0 && $('#volGuide').getClientRects().length > 0"))
        page.click("#sndSwitch")
        check("the Voice switch mutes the part's voice at once", js("S.gGuide.gain.value") == 0)
        page.click("#sndSwitch")
        page.click("#guideBtn")
        check("You (your recorded voice) is there while a take is open", js("$('#takeBtn').getClientRects().length > 0"))
        page.click("#takeBtn")
        page.screenshot(path="/tmp/pc-take-you.png")
        page.click("#sndSwitch")
        check("You turns your recorded voice off while it plays", js("[S.takeMuted, S.gTake.gain.value, $('#takeBtn').getAttribute('aria-pressed')]") == [True, 0, "false"])
        js("(() => { const r = $('#volTake'); r.value = '1.5'; r.dispatchEvent(new Event('input', { bubbles: true })); })()")
        check("moving its slider turns it on again at that volume, and it is remembered", js("[S.takeMuted, S.gTake.gain.value, $('#volTakeV').textContent, localStorage.getItem('pc-voltake')]") == [False, 1.5, "150%", "1.5"])
        check("the take's sound goes through You", js("window.TO_TAKE > 0"))
        page.click("#takeBtn")
        press("#play")
        check("stop: the take stays open, the playhead inside it", js("S.review") is None and js(SOUNDING) == 0 and js("S.study && S.study.no") == 1 and k1["a"] - 0.001 <= js("S.pos") <= k1["b"] + 0.001, str(js("S.pos")))
        press("#play")
        page.wait_for_function("!S.review", timeout=6000)
        at_start = lambda: near(js("S.pos"), max(0, k1["a"]), 0.001)
        check("at its end it stops by itself and goes back to the take's start (3.15.1)", js(SOUNDING) == 0 and at_start(), str(js("S.pos")))
        js("(t) => seek(t)", k1["b"] - 0.8)
        press("#play")
        page.wait_for_function("S.review")
        page.wait_for_function("!S.review", timeout=6000)
        check("also when it played from the middle", at_start(), str(js("S.pos")))
        press("#play")
        page.wait_for_function("S.review")
        js("Object.defineProperty(document, 'hidden', { value: true, configurable: true })")
        page.wait_for_function("!S.review", timeout=6000, polling=100)
        js("delete document.hidden")
        check("also with the screen off", at_start(), str(js("S.pos")))
        press("#play")
        page.wait_for_function("S.review")
        js("S.review.until = S.review.song0 + 0.8")  # as Listen on a section does
        page.wait_for_function("!S.review", timeout=6000)
        check("after one section the playhead stays there", near(js("S.pos"), max(0, k1["a"]) + 0.8, 0.2), str(js("S.pos")))
        js("seek(30)")  # at the take's end
        press("#play")
        wait(200)
        check("Play at the take's end starts from its start", js("S.review") is not None and js("S.review.voiceOff") < 0.05, str(js("S.review && S.review.voiceOff")))
        open_take(1)
        wait(200)
        check("another take takes over: it stops the first and opens paused", js("S.study.no") == 2 and js("S.review") is None and js(SOUNDING) == 0 and js("$('#studyTxt').textContent").startswith("Take 2"))
        js("S.backBuf = S.guideBuf")
        press("#play")
        wait(200)
        check("with a backing: voice, part and backing", js(SOUNDING) == 3, str(js(SOUNDING)))
        press("#play")
        js("S.backBuf = null")
        # 3.2.30: the song before the take is greyed out: the lane's top left corner (before the playhead) is darker or lighter than without
        PIX = "(() => { const c = $('#lane'), d = window.devicePixelRatio || 1; draw(); return [...c.getContext('2d').getImageData(Math.round(60 * d), Math.round(4 * d), 1, 1).data].slice(0, 3); })()"
        veiled = js(PIX)
        page.keyboard.press("Escape")
        js("draw()")
        check("outside the take the graph is greyed out", js(PIX) != veiled, f"{veiled} {js(PIX)}")
        check("the song's controls are back after closing", js("$('#prevSong').getClientRects().length > 0 && $('#pracMore').getClientRects().length > 0 && !document.body.classList.contains('studying')"))
        check("Esc closes it: your zoom comes back", js("S.study") is None and js("$('#studyBar').hidden") and near(js("S.win"), win0, 0.001), f"{js('S.win')} {win0}")
        open_take(1)
        press("#studyClose")
        check("You goes when the take closes", js("$('#takeBtn').getClientRects().length") == 0)
        check("so does Close take", js("S.study") is None and js("$('#studyBar').hidden"))
        js("document.querySelector('#tabPractise').click()")
        page.wait_for_function("document.body.dataset.mode === 'practise'")
        open_take(1)
        press("#play")
        wait(200)
        js("document.querySelector('#tabListen').click()")
        page.wait_for_function("document.body.dataset.mode === 'listen'")
        wait(100)
        check("another tab closes it and stops it", js("S.study") is None and js("S.review") is None and js(SOUNDING) == 0, str(js("[S.study && S.study.no, !!S.review, STARTED.filter(s => s.on).length]")))
        js("document.querySelector('#tabPractise').click()")
        page.wait_for_function("document.body.dataset.mode === 'practise'")
        open_take(1)
        press("#studyClose")
        sing(1.0, 2.0)
        check("singing again after Close: Play plays the song, not a take", js("S.study") is None and len(takes()) == 4, str(len(takes())))

        # ---------- voice timing (3.2.32): the takes follow Delay compensation; no slider of their own ----------
        check("no Voice timing slider under the recordings", js("!document.querySelector('#alignRow')"))
        listen(3)  # take 1 (a fourth one came since)
        wait(300)
        was, was_all = takes()[0], takes()
        slide("#delay", 180)  # 100 ms more: your voice is moved 100 ms earlier
        now = takes()[0]
        check("more delay: every take moves earlier", near(now["a"] - was["a"], -0.1, 0.001) and near(js("S.takes[0].delay"), 0.18, 0.001) and all(near(n["a"] - w["a"], -0.1, 0.001) for n, w in zip(takes(), was_all)), str(now))
        wait(400)
        check("a take that plays goes on with the new timing", js("S.review && S.review.take.no") == 1, str(js("S.review && S.review.take.no")))
        slide("#delay", 20)
        check("less delay: later", near(takes()[0]["a"] - was["a"], 0.06, 0.001))
        check("saved for new recordings too", near(js("S.delay"), 0.02, 0.001) and js("localStorage.getItem('pc-delay')") == "20" and text("#delayV") == "20 ms")
        slide("#delay", 80)
        check("back where it was, with about the same score", near(takes()[0]["a"], was["a"], 0.001) and near(takes()[0]["score"], was["score"], 2), f"{was} {takes()[0]}")
        press("#play")

        check("no Save button any more (3.2.29)", not js("[...document.querySelectorAll('#takesPanel button')].some(b => b.textContent === 'Save')"))
        press("#studyClose")

        # ---------- the two delays ----------
        slide("#pdelay", 200)
        check("picture delay", near(js("S.pdelay"), 0.2, 0.001) and js("localStorage.getItem('pc-pdelay')") == "200" and text("#pdelayV") == "200 ms")
        wait(50)
        check("a warning when the delay compensation is much lower", "lower than your Picture delay (200 ms)" in js("$('#delayHint').textContent") and not js("$('#delayHint').hidden"))
        slide("#delay", 220)
        check("gone when it fits", js("$('#delayHint').hidden") and near(js("S.delay"), 0.22, 0.001))
        press("#pdDown")
        check("− moves 20 ms", near(js("S.pdelay"), 0.18, 0.001))
        press("#pdUp")
        press("#pdUp")
        check("+ too", near(js("S.pdelay"), 0.22, 0.001))

        # ---------- what you sing while paused ----------
        js("seek(1.2)")
        wait(300)
        check("paused: the note you sing", page.inner_text("#rYou") == "C3", page.inner_text("#rYou"))

        # ---------- bugs found when recording moved to its own files (3.1.1) ----------
        slide("#delay", 800)
        js("() => { const b = document.createElement('button'); b.className = 'fix-delay'; b.dataset.ms = 60; $('#resultText').append(b); b.click(); b.remove(); }")
        check("slow headphones: adding 60 ms to 800 ms makes 860, not 600", near(js("S.delay"), 0.86, 0.001), str(js("S.delay")))
        slide("#delay", 80)
        slide("#pdelay", 0)
        # two takes of a slower run, tapped quickly one after the other: the speed has to be prepared first
        js("S.takes.forEach(k => { k.rate = 0.8; })")
        listen(3)  # take 1: its speed is being prepared
        open_take(2)  # take 2 opened before take 1 is ready
        page.wait_for_function("!$('#play').disabled && !S.prepP", timeout=20000)
        wait(300)
        check("a take opened while another got ready: the first does not start late", js("S.review") is None and js(SOUNDING) == 0 and js("S.study.no") == 2, f"{js(SOUNDING)}")
        press("#play")
        page.wait_for_function("S.review", timeout=20000)
        wait(400)
        check("Play then plays the open one", js(SOUNDING) == 2 and js("S.review.take.no") == 2, f"{js(SOUNDING)}")
        check("the speed button shows the take's speed", text("#spdV") == "80%" and not js("$('#spdV').hidden"), text("#spdV"))
        press("#play")
        wait(100)
        check("and stops completely", js(SOUNDING) == 0, str(js(SOUNDING)))
        js("S.takes.forEach(k => { k.rate = 0.7; })")
        listen(2)
        wait(30)
        open_song("Evening")
        wait(2500)
        check("a take that gets ready after you opened another song does not start", js("S.review") is None and js(SOUNDING) == 0, str(js(SOUNDING)))
        js("S.takes.forEach(k => { k.rate = 1; })")
        check("recordings of another song: their song is named, and no playing over the wrong backing", "Morning" in rows()[0][1] and rows()[0][2] is False and js("S.study") is None, str(rows()[0]))
        js("seek(1)")
        press("#play")
        wait(2200)
        open_song("Morning")
        wait(600)
        check("a take keeps the name of its song when you open the next one right away", takes()[-1]["song"] == "Evening", str(takes()[-1]))
        check("back in the first song its takes can be opened again", rows()[1][2] is True, str(rows()[:2]))
        js("S.ctx.resume()")

        # ---------- measuring ----------
        card = lambda: page.inner_text("#calTitle")
        btn = lambda n: js("(n) => [...document.querySelectorAll('#calBtns button')].find(b => b.textContent === n).click()", n)
        press("#calBtn")
        page.wait_for_function("document.querySelectorAll('#calBtns button').length === 2")
        wait(200)
        check("the window opens with a microphone check", card() == "Measure delay" and js("$('.cal-mic-note').textContent") == "heard ✓", js("$('.cal-mic-note').textContent"))
        btn("Start measuring")
        wait(50)
        check("step 1 is explained", card().startswith("Step 1 of 2"))
        btn("OK, start")
        page.wait_for_function("S.cal")
        js("claps(0.35)")
        js("() => { const a = window.OUT = S.ctx.createAnalyser(); a.fftSize = 32768; S.limiter.connect(a); }")
        page.wait_for_function("S.ctx.currentTime > S.cal.from + 1")
        loud = "(() => { const d = new Float32Array(32768); OUT.getFloatTimeDomainData(d); return Math.max(...d); })()"
        was = js(loud)
        page.keyboard.press("Space")
        check("Space does not start the song behind the window", not js("S.playing"))
        if not js("$('#calView').hidden"):
            page.keyboard.press("Escape")
        wait(1100)
        check("cancelled: the piano stops too", was > 0.02 and js(loud) < 0.001, f"{was} {js(loud)}")
        check("Esc cancels the measurement", js("$('#calView').hidden"))
        if not js("$('#calView').hidden"):
            btn("Cancel")
            wait(200)
        js("noClaps()")
        check("Cancel closes it", js("$('#calView').hidden") and js("S.cal") is None and js("document.body.style.overflow") == "")
        press("#calBtn")
        page.wait_for_function("document.querySelectorAll('#calBtns button').length === 2")
        page.mouse.click(5, 5)
        page.go_back()
        wait(200)
        check("the phone's Back closes it", js("$('#calView').hidden") and js("$('#backToast').hidden"))
        js("$('#micOn').checked && $('#micOn').click(); window.micWait = 1500")
        wait(100)
        press("#calBtn")
        wait(100)
        check("waiting for the microphone: says so, with a way out", "Allow the microphone" in page.inner_text("#calBody") and js("[...document.querySelectorAll('#calBtns button')].map(b => b.textContent)") == ["Cancel"], page.inner_text("#calBody")[:80])
        page.wait_for_function("document.querySelectorAll('#calBtns button').length === 2 && S.mic", timeout=8000)
        btn("Start measuring")
        wait(50)
        btn("OK, start")
        page.wait_for_function("S.cal")
        page.wait_for_function("document.querySelector('#calTitle').textContent === 'Step 1 did not work'", timeout=25000)
        check("no claps: says so and offers another try", "almost nothing" in page.inner_text("#calBody") or "claps were heard" in page.inner_text("#calBody"), page.inner_text("#calBody"))
        btn("Redo step 1")
        wait(50)
        btn("OK, start")
        page.wait_for_function("S.cal")
        js("claps(0.35)")
        page.wait_for_function("document.querySelector('#calTitle').textContent.startsWith('Step 2 of 2')", timeout=25000)
        wait(50)
        btn("OK, start")
        page.wait_for_function("S.cal")
        js("claps(0.15)")
        wait(4000)
        check("step 2 lights the keys", js("document.querySelectorAll('.cal-piano .lit').length") == 1)
        page.wait_for_function("document.querySelector('#calTitle').textContent === 'Results'", timeout=25000)
        btn("Use these")
        wait(100)
        check("both delays are set from the claps", near(js("S.delay"), 0.35, 0.045) and near(js("S.pdelay"), 0.2, 0.011) and js("$('#calView').hidden"), f"{js('S.delay')} {js('S.pdelay')} {status()}")

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
