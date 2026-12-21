"""Playing: Play and Pause, jumping, loops, speed, repeat modes, next and previous song, the click, the guide tone, the lock screen.

Run from the repository folder:  python3 tests/test_play.py   (needs: pip install playwright)
Made-up songs only. The browser's sound runs for real (nobody hears it); what is started is written down by SPY.
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready

SPY = """window.SPY = { locks: 0, lockWait: 0, clicks: [], buffers: 0, media: {}, draws: 0 };
Object.defineProperty(navigator, 'wakeLock', { value: { request: () => new Promise((ok) => setTimeout(() => {
  SPY.locks++; let on = true; const l = { get released() { return !on; }, release: () => { if (on) { on = false; SPY.locks--; } return Promise.resolve(); } }; SPY.lock = l; ok(l); }, SPY.lockWait)) } });
{ const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (t) { if (this.type === 'square') SPY.clicks.push([t, this.frequency.value]); return start.apply(this, arguments); };
  const stop = OscillatorNode.prototype.stop; OscillatorNode.prototype.stop = function (t) { if (this.type === 'square' && t === undefined) SPY.clicks.forEach((c) => { if (c[0] > this.context.currentTime + 0.001) c.cut = true; }); return stop.apply(this, arguments); };
  const bs = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { if (this.buffer.duration > 5) SPY.buffers++; return bs.apply(this, arguments); };
  const h = MediaSession.prototype.setActionHandler; MediaSession.prototype.setActionHandler = function (a, f) { SPY.media[a] = f; return h.call(this, a, f); }; }
"""
# how often the graph is drawn in one frame
DRAWS = """async () => { const g = $('#lane').getContext('2d'), old = g.setTransform; let n = 0, f = 0; g.setTransform = function (...a) { n++; return old.apply(this, a); };
  const t = performance.now(); while (performance.now() - t < 500) { await new Promise(requestAnimationFrame); f++; } delete g.setTransform; return n / f; }"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(SPY)
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        for k, name in enumerate(("Morning", "Noon", "Evening")):  # the newest song is the first in the list
            js(SONG, [name, 2 - k])
        js(SONG, ["Elsewhere", 7])
        js("""async () => { const s = (await libList()).find(x => x.name === 'Elsewhere'); s.part = 'Alto 1'; await libPutRaw(s); await libMeta();
              localStorage.setItem('pc-owner-parts', '["Tenor"]'); S.part = 'Tenor'; S.toneSound = 'tone'; }""")
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        status = lambda: page.inner_text("#status")
        playing = lambda: js("S.playing")
        song = lambda: page.inner_text("#songName")

        def press(sel):
            js("(s) => document.querySelector(s).click()", sel)

        def toggle(sel):  # a sound switch opens its pop-up; on/off is in there (3.2.37)
            press(sel)
            press("#sndSwitch")
            press(sel)

        def open_song(name):
            js("(id) => openLibSong(id)", ids[name])
            js("S.beat = { bpm: 120, offset: 0, bar: 0, bpb: 4, auto: false }; S.mkey = { tonic: 0, mode: 'major', auto: false }; S.pdelay = 0")
            wait(150)

        open_song("Morning")
        # ---------- the target note changes with the graph's playhead, not after the Voice delay (3.2.18) ----------
        # Morning: A3 from 1.0 s, D3 from 1.5 s. Find the song time at which the note above the graph turns to D3.
        TURN = """async ([delay, pdelay]) => { S.delay = delay; S.pdelay = pdelay; seek(1.0); play();
          let at = null; for (let k = 0; k < 120 && at === null; k++) { await new Promise(r => requestAnimationFrame(r));
            if (/^D/.test($('#rTarget').textContent)) at = songTime(); if (songTime() > 2.4) break; }
          stop(); S.delay = 0; S.pdelay = 0; return at; }"""
        for d, pd in ((0.4, 0), (0.4, 0.2)):
            at = js(TURN, [d, pd])
            check(f"Voice delay {d}, picture delay {pd}: the target note turns when the playhead reaches the next note", at is not None and 1.5 + pd - 0.02 <= at <= 1.5 + pd + 0.12, str(at))
        js("seek(0)")
        # ---------- play, pause, jump, the end ----------
        press("#play")
        wait(700)
        t = js("songTime()")
        check("Play: the song runs, the button shows Pause", playing() and 0.3 < t < 1.2 and js("$('#play').getAttribute('aria-label')") == "Pause", str(t))
        check("the screen stays on", js("SPY.locks") == 1)
        page.keyboard.press("Space")
        check("Space pauses", not playing() and js("$('#play').getAttribute('aria-label')") == "Play" and js("S.pos") > t - 0.05)
        check("the screen may go dark again", js("SPY.locks") == 0)
        js("seek(30)")
        check("a jump while paused stays paused", not playing() and js("S.pos") == 30 and page.inner_text("#time") == "0:30 / 1:00", page.inner_text("#time"))
        press("#play")
        press("#restart")
        wait(200)
        check("Start over, while playing", playing() and js("songTime()") < 0.6, str(js("songTime()")))
        js("seek(59.4)")
        wait(1300)
        check("at the end it stops there", not playing() and js("S.pos") == 60, str(js("S.pos")))
        press("#play")
        wait(150)
        check("Play again starts from the top", playing() and js("songTime()") < 0.5)
        js("stop()")

        # ---------- loop ----------
        js("S.loop.a = 10; S.loop.b = 11; S.loop.on = true; seek(30)")
        press("#play")
        wait(100)
        check("outside the loop, Play starts at the loop", 9.9 < js("songTime()") < 10.5, str(js("songTime()")))
        wait(1300)
        check("the loop goes round", playing() and 9.9 < js("songTime()") < 11.05, str(js("songTime()")))
        js("$('#lead').value = $('#lead').options[1].value; $('#lead').dispatchEvent(new Event('change'))")
        lead = js("S.loop.lead")
        js("seek(30)")
        check("the lead-in starts a little earlier", lead > 0 and abs(js("songTime()") - (10 - lead)) < 0.3, str([lead, js("songTime()")]))
        js("S.loop.lead = 0; $('#lead').value = '0'; stop()")
        press("#clearLoop")
        check("Clear removes the loop", js("[S.loop.a, S.loop.b, S.loop.on]") == [None, None, False])

        # ---------- speed ----------
        js("seek(20); $('#tempo').value = '0.8'; $('#tempo').dispatchEvent(new Event('change'))")
        page.wait_for_function("S.stretch && S.stretch.rate === 0.8", timeout=60000)
        press("#play")
        wait(200)
        a = js("[songTime(), S.ctx.currentTime]")
        wait(1000)
        b = js("[songTime(), S.ctx.currentTime]")
        check("80 %: the song runs slower", abs((b[0] - a[0]) / (b[1] - a[1]) - 0.8) < 0.02, str((b[0] - a[0]) / (b[1] - a[1])))
        js("$('#tempo').value = '1'; $('#tempo').dispatchEvent(new Event('change'))")
        wait(150)
        check("back to the original while playing: it goes on", playing() and js("S.rate") == 1 and js("songTime()") > b[0] - 0.1)
        js("stop()")

        # ---------- the click ----------
        def clicks(mode, start=20.05, rate=1):
            while js("S.met.mode") != mode:
                toggle("#metBtn")
            js("(t) => { SPY.clicks = []; seek(t); play(); }", start)
            wait(2300)
            got = js("SPY.clicks.map(([at, f]) => [+(S.pos0 + (at - S.startAt) * S.rate).toFixed(3), f])")
            js("stop()")
            return got

        got = clicks("all")
        check("click on every beat, beat 1 higher", got[:4] == [[20.5, 1400], [21, 1400], [21.5, 1400], [22, 2200]], str(got))
        toggle("#metBtn")
        check("one tap turns it off", js("[S.met.mode, $('#metBtn').getAttribute('aria-pressed')]") == ["off", "false"])
        check("off: silence", clicks("off") == [])
        toggle("#metBtn")
        check("the next tap turns it on again", js("S.met.mode") == "all")
        toggle("#metBtn")

        # ---------- the guide tone ----------
        js("seek(10.6); play()")
        wait(250)
        want = js("Math.round(S.tM[Math.round(songTime() * 100)])")
        check("the guide tone follows the notes", js("S.tone && S.tone.m") == want, str([js("S.tone && S.tone.m"), want]))
        js("stop()")
        check("and ends with the song", js("S.tone === null"))

        # ---------- repeat modes, next and previous ----------
        modes = []
        js("S.pmode = 'off'")
        for _ in range(5):
            press("#songLoop")
            modes.append([js("S.pmode"), js("S.loop.on")])
        check("the repeat button goes through its modes", modes == [["song", True], ["part", False], ["partloop", False], ["shuffle", False], ["off", False]], str(modes))
        press("#nextSong")
        page.wait_for_function("$('#songName').textContent === 'Noon'", timeout=10000)
        wait(200)
        check("next song, still paused", not playing() and "(2 of 3 in Tenor)" in status(), status())
        press("#prevSong")
        page.wait_for_function("$('#songName').textContent === 'Morning'", timeout=10000)
        wait(200)
        js("S.pmode = 'part'; seek(59.3); play()")
        page.wait_for_function("$('#songName').textContent === 'Noon' && S.playing", timeout=10000)
        check("playing the part: the next song starts by itself", playing())
        js("stop()")
        open_song("Evening")
        js("S.pmode = 'part'; seek(59.3); play()")
        wait(1500)
        check("after the last song it ends", not playing() and "last song of Tenor" in status(), status())
        js("S.pmode = 'partloop'; seek(59.3); play()")
        page.wait_for_function("$('#songName').textContent === 'Morning' && S.playing", timeout=10000)
        check("repeating the part: from the top again", True)
        js("stop(); S.pmode = 'shuffle'; S.shuf = null")
        seen = [song()]
        for _ in range(2):
            press("#nextSong")
            page.wait_for_function("(n) => $('#songName').textContent !== n", arg=seen[-1], timeout=10000)
            wait(200)
            seen.append(song())
        check("shuffle plays every song once", sorted(seen) == ["Evening", "Morning", "Noon"], str(seen))
        js("S.pmode = 'off'")

        # ---------- the lock screen ----------
        open_song("Morning")
        press("#play")
        wait(300)
        check("the lock screen shows the song", js("navigator.mediaSession.metadata.title") == "Morning" and js("navigator.mediaSession.playbackState") == "playing")
        js("SPY.media.pause()")
        check("its pause button", not playing() and js("navigator.mediaSession.playbackState") == "paused")
        line = lambda: js("navigator.mediaSession.metadata.title")
        check("paused in words, in front of the song name", line() == "Paused · Morning", line())
        art = lambda: js("Promise.all(navigator.mediaSession.metadata.artwork.map(a => fetch(a.src).then(r => a.src.split('/').pop() + ' ' + r.status)))")
        check("and the paused picture", art() == ["icon-paused-192.png 200", "icon-paused-512.png 200"], str(art()))
        js("seek(30); SPY.media.seekforward({ seekOffset: 10 })")
        check("its forward button", js("S.pos") == 40)
        js("SPY.media.seekto({ seekTime: 12 }); SPY.media.play()")
        wait(200)
        check("and playing again: only the name", line() == "Morning" and art() == ["icon-192.png 200", "icon-512.png 200"], str([line(), art()]))
        check("its play button", playing() and 12 <= js("songTime()") < 13)
        js("SPY.media.nexttrack(); SPY.media.nexttrack()")
        page.wait_for_function("$('#songName').textContent === 'Evening' && S.playing", timeout=10000)
        check("two quick taps on next: two songs on", True)
        js("stop()")

        # ---------- bugs found while moving (17/12/2026, fixed in 3.0.16) ----------
        open_song("Morning")
        press("#play")
        wait(300)
        for _ in range(5):
            js("seek(songTime() + 2)")
            wait(60)
        n = js(DRAWS)
        check("jumping while playing does not make the phone draw everything several times", n < 1.3, f"{n:.1f} times per frame")
        js("stop()")
        wait(200)
        js("SPY.lockWait = 200; void play()")
        wait(50)
        js("stop()")
        wait(400)
        check("a quick Pause: the screen may go dark", js("SPY.locks") == 0, str(js("SPY.locks")))
        js("SPY.lockWait = 0")
        js("void play()")
        wait(100)
        js("SPY.lock.release(); document.dispatchEvent(new Event('visibilitychange'))")  # the phone was locked and opened again
        wait(100)
        check("back in the app while it plays: the screen stays on again", js("SPY.locks") == 1, str(js("SPY.locks")))
        js("stop()")

        js("S.pmode = 'shuffle'; S.shuf = null")
        press("#nextSong")
        wait(1500)
        js("(id) => { S.part = 'Alto 1'; return openLibSong(id); }", ids["Elsewhere"])
        press("#nextSong")
        wait(1500)
        check("shuffle stays in the part you are in", song() == "Elsewhere", song())
        js("void play()")
        wait(200)
        press("#nextSong")
        wait(200)
        js("stop()")
        check("the only song of a part: after Next and Pause the lock screen shows paused", js("navigator.mediaSession.playbackState") == "paused")
        js("S.part = 'Tenor'; S.pmode = 'off'; S.shuf = null")

        open_song("Morning")
        js("seek(10); void play()")
        wait(200)
        js("for (const v of ['0.8', '0.7']) { $('#tempo').value = v; $('#tempo').dispatchEvent(new Event('change')); }")
        page.wait_for_function("S.stretch && S.stretch.rate === 0.7 && !$('#play').disabled", timeout=60000)
        wait(300)
        check("another speed while the first is still being made: the song plays on", playing() and js("S.rate") == 0.7, str(js("[S.playing, S.rate]")))
        js("stop(); $('#tempo').value = '1'; $('#tempo').dispatchEvent(new Event('change'))")

        js("void play()")
        wait(200)
        js("S.sug = { changes: [] }; SPY.media.nexttrack()")  # a review is open: no other song may open
        wait(1200)
        js("S.sug = null")
        check("next on the lock screen during a review: refused, and the controls show Pause is over", js("S.skip === null") and js("navigator.mediaSession.playbackState") == "paused" and song() == "Morning"
              and line() == "Paused · Morning",
              str([js("!!S.skip"), js("navigator.mediaSession.playbackState")]))
        js("S.skip = null; S.keepMedia = false; stop()")

        # a phone that had a retired click mode saved starts with the click on
        js("localStorage.setItem('pc-met', 'back')")
        page.reload()
        ready(page)
        check("an old saved mode (2 & 4) now means on", page.evaluate("[S.met.mode, S.met.on, $('#metBtn').getAttribute('aria-pressed')]") == ["all", True, "true"])

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
