"""The heart of the app: finding the pitch line and the beat, playing, speed, backup and restore. Made-up data only.

Run from the repository folder:  python3 tests/test_core.py   (needs: pip install playwright)
These checks describe what the app must keep doing while the code is split into modules.
"""
import functools
import io
import json
import math
import struct
import tempfile
import threading
import wave
import zipfile
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

SR = 22050
NOTES = [57, 60, 64, 62]          # A3 C4 E4 D4, 2 s each


def wav(sample, seconds):
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(32000 * max(-1, min(1, sample(i / SR))))) for i in range(int(SR * seconds))))
    return out.getvalue()


def voice(t):
    f = 440 * 2 ** ((NOTES[min(3, int(t / 2))] - 69) / 12)
    return 0.3 * math.sin(2 * math.pi * f * t) + 0.12 * math.sin(4 * math.pi * f * t)


def drum(t, bpm=100):
    x = t % (60 / bpm)            # a short thump on every beat
    return 0.8 * math.exp(-x * 60) * math.sin(2 * math.pi * 90 * x)


PITCH = """(buf) => pitchLineOf(buf, null, 'low').then(p => [1, 3, 5, 7].map(t => {
  let k = 0; while (p.tt[k] < t) k++; return Math.round(p.mm[k] * 10) / 10; }))"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []

        def open_app():
            page = browser.new_context(accept_downloads=True, viewport={"width": 1366, "height": 768}).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(base)
            ready(page)
            return page

        page = open_app()
        page.evaluate("fullText = () => $('#restText').textContent")

        # ---------- empty library ----------
        page.evaluate("backupLibrary(null, $('#fullBackup'), $('#restText'))")
        check("backup of an empty library says so", "empty" in page.evaluate("fullText()"), page.evaluate("fullText()"))

        # ---------- looking for new songs on Dropbox ----------
        page.evaluate("checkShared(false)")
        check("no shared songs: nothing to check", page.evaluate("S.lastCheck") == 0)
        page.route("https://www.dropbox.com/**", lambda r: r.abort())
        page.route("https://dl.dropboxusercontent.com/**", lambda r: r.abort())
        page.evaluate("setShared('https://www.dropbox.com/scl/fi/x/Test.zip?rlkey=1', 'Tenor')")
        page.evaluate("checkShared(false)")
        check("the time of the last check is remembered", page.evaluate("Date.now() - S.lastCheck < 60000"))
        page.evaluate("localStorage.removeItem('pc-shared')")

        # ---------- a song from two files ----------
        page.set_input_files("#guideFile", {"name": "Test_tune.wav", "mimeType": "audio/wav", "buffer": wav(voice, 8)})
        page.wait_for_selector("#addLib:not([hidden])", state="attached", timeout=60000)
        page.set_input_files("#backFile", {"name": "drums.wav", "mimeType": "audio/wav", "buffer": wav(drum, 30)})
        page.wait_for_function("S.backBuf && S.beat && S.beat.bpm", timeout=60000)
        found = page.evaluate(f"({PITCH})(S.guideBuf)")
        check("the pitch line finds the notes", all(abs(a - b) < 0.3 for a, b in zip(found, NOTES)), str(found))
        bpm = page.evaluate("S.beat.bpm")
        check("the beat is found (100 BPM)", abs(bpm - 100) < 0.5, str(bpm))

        # ---------- play, pause, seek, loop ----------
        page.evaluate("play()")
        page.wait_for_timeout(900)
        check("Play moves the song", page.evaluate("S.playing && songTime() > 0.3"))
        page.evaluate("seek(5)")
        page.wait_for_timeout(300)
        check("jumping while playing keeps playing", page.evaluate("S.playing && songTime() > 5 && songTime() < 6.5"))
        page.evaluate("stop()")
        check("Pause stops it", not page.evaluate("S.playing"))
        page.evaluate("S.loop.a = 2; S.loop.b = 3; S.loop.on = true; S.pos = 2; play()")
        page.wait_for_timeout(1800)
        t = page.evaluate("songTime()")
        check("a loop stays between its ends", 1.9 < t < 3.2, str(t))
        page.evaluate("stop(); S.loop.on = false; S.loop.a = S.loop.b = null")

        # ---------- speed ----------
        for name, js, where, want in (("whole song", "S.rate = 0.8; prepareTempo({whole: true})", "S.stretch.guide", 37.5),
                                ("a short loop", "S.rate = 0.8; S.loop.a = 0; S.loop.b = 8; S.loop.on = true; prepareTempo()", "S.stretchHQ.guide", 10)):
            page.evaluate(js)
            secs = page.evaluate(f"{where}.duration")
            check(f"80 % speed, {name}: longer", abs(secs - want) < 0.4, str(secs))
            got = page.evaluate(f"""(async () => {{ const p = await pitchLineOf({where}, null, 'low');
                return [1.25, 3.75, 6.25, 8.75].map(t => {{ let k = 0; while (p.tt[k] < t) k++; return p.mm[k]; }}); }})()""")
            check(f"80 % speed, {name}: the same pitch", all(x is not None and abs(x - n) < 0.4 for x, n in zip(got, NOTES)), str(got))
        page.evaluate("S.rate = 1; S.loop.on = false; S.loop.a = S.loop.b = null")

        # ---------- library, backup, restore ----------
        page.evaluate("$('#addLib').click()")
        page.wait_for_function("S.cur.libId != null", timeout=30000)
        page.evaluate("""(async () => { const s = await libGet(S.cur.libId);
            s.lyrics = [{ t: 0.5, text: 'La la – é' }, { t: 4, text: 'lu' }]; await libPut(s); })()""")
        song = """(async () => { const s = (await libList())[0]; const sum = a => { let h = 0; for (const v of new Uint8Array(a)) h = (h * 31 + v) | 0; return h; };
            return JSON.stringify([s.name, partOf(s), s.lyrics, sum(s.pcm), sum(f32buf(s.contour)), backsOf(s).map(b => [b.name, b.blob.size])]); })()"""
        before = page.evaluate(song)
        with page.expect_download() as d:
            page.evaluate("void backupLibrary(null, $('#fullBackup'), $('#restText'))")
        path = Path(tempfile.mkdtemp()) / d.value.suggested_filename
        d.value.save_as(path)
        with zipfile.ZipFile(path) as z:
            check("the backup is a sound zip file", z.testzip() is None)
            man = json.loads(z.read("part-coach-backup.json"))
            check("the backup lists the song", [s["name"] for s in man["songs"]] == ["Test tune"], str(man["songs"])[:200])

        # the same backup, packed again with compression (some file apps do this)
        packed = path.with_name("packed.zip")
        with zipfile.ZipFile(path) as z, zipfile.ZipFile(packed, "w", zipfile.ZIP_DEFLATED) as out:
            for n in z.namelist():
                out.writestr(n, z.read(n))
        for name, file in (("backup", path), ("compressed backup", packed)):
            other = open_app()
            other.set_input_files("#restFile", str(file))
            other.get_by_role("button", name="Restore and replace").click()
            other.evaluate("(async () => { for (let i = 0; i < 150 && !(await libList()).length; i++) await new Promise(r => setTimeout(r, 200)); })()")
            other.wait_for_timeout(1500)
            check(f"restoring the {name} on another device brings back exactly the same song", other.evaluate(song) == before)
        other.set_input_files("#restFile", {"name": "x.zip", "mimeType": "application/zip", "buffer": b"not a zip at all" * 9})
        other.get_by_role("button", name="Restore and replace").click()
        other.wait_for_function("/not a Part Coach backup/.test($('#restText').textContent)", timeout=10000)
        check("a wrong file is refused with a reason", other.evaluate("libList().then(l => l.length)") == 1)

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
