"""Loading a song from files: a vocals file or a Nail the Pitch session as the guide, a backing file, Remove, Add to
library (with and without its backing), another backing for a library song, and files that cannot be read.

Run from the repository folder:  python3 tests/test_load_files.py   (needs: pip install playwright)
Made-up sounds only. With PRINT=1 it also prints what the screen showed after each step, to compare two versions of the code.
"""
import functools
import io
import json
import math
import os
import struct
import threading
import wave
import zipfile
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready


def wav(notes, sr=22050, secs=1.0, vol=9000):
    """a made-up tune: one note (Hz) per secs, mono"""
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        n = int(sr * secs)
        w.writeframes(b"".join(struct.pack("<h", int(vol * math.sin(2 * math.pi * f * i / sr))) for f in notes for i in range(n)))
    return out.getvalue()


def session():
    """a small Nail the Pitch session: a manifest with the pitch line, and the recording"""
    out = io.BytesIO()
    pitch = [0 if i < 10 else 36 + (i // 50) for i in range(300)]  # MIDI - 21; 0 = no note
    man = {"pitchData": pitch, "timestamps": [i * 0.02 for i in range(300)], "recording": "recording.wav"}
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
        z.writestr("manifest.json", json.dumps(man))
        z.writestr("recording.wav", wav([220.0, 246.9, 261.6], secs=2.0))
    return out.getvalue()


# what the screen and the app hold now (no detected beat or key: they come a moment later and are not part of this)
SHOWN = """async () => {
  let n = 0, m = 0; for (const v of S.tM || []) if (v === v) { n++; m += v; }
  const lib = await libList(), last = lib.length ? await libGet(lib[lib.length - 1].id) : null;
  return {
    status: $('#status').textContent, song: $('#songName').textContent, guide: $('#guideName').textContent,
    backName: $('#backName').textContent, backClear: $('#backClear').hidden, addLib: $('#addLib').hidden,
    cur: S.cur ? { lib: S.cur.libId != null, fromFile: S.cur.fromFile } : null,
    guideLen: S.guideBuf ? [S.guideBuf.length, S.guideBuf.sampleRate] : null, backLen: S.backBuf ? S.backBuf.length : null,
    line: [S.tT ? S.tT.length : null, n, +m.toFixed(1), S.tT && S.tT.length ? +S.tT[0].toFixed(3) : null], dur: +S.dur.toFixed(2),
    lyrics: S.lyrics.length, backs: S.curBacks.map((b) => [b.name, !!b.sep]), sel: S.curBackSel, pick: $('#backPick').hidden,
    blob: S.curBackBlob ? S.curBackBlob.name || S.curBackBlob.type : null,
    lib: lib.map((x) => x.name),
    saved: last && { name: last.name, sr: last.sr, pcm: last.pcm.byteLength, tt: last.tt ? last.tt.length : null, backs: (last.backs || []).map((b) => [b.name, !!b.sep]), sel: last.backSel },
  };
}"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    shown = []
    vocals = wav([220.0, 261.6, 293.7, 329.6])
    backing = wav([110.0, 130.8], secs=2.0, vol=5000)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")

        def look(step, ms=1500):
            wait(ms)
            s = js(SHOWN)
            shown.append([step, s])
            return s

        def give(input_id, name, data, mime="audio/wav"):
            page.set_input_files(input_id, {"name": name, "mimeType": mime, "buffer": data})

        # a vocals file: its pitch line is found
        give("#guideFile", "My_tune.wav", vocals)
        page.wait_for_function("/^Ready/.test($('#status').textContent)", timeout=60000)
        s = look("vocals file")
        check("a vocals file is the guide", s["song"] == "My tune" and s["guide"] == "My_tune.wav" and s["guideLen"] == [176400, 44100], str(s))
        check("…its pitch line was found", s["line"][1] > 100, str(s["line"]))
        check("…offered for the library", not s["addLib"] and s["cur"] == {"lib": False, "fromFile": True}, str(s["cur"]))
        # today the warm-up's backing (open at the start) stays loaded under the new guide: see TODO, Ideas
        check("…the backing that was there stays", s["status"] == "Ready. Press Play and sing along." and s["backName"] == "Warm-up chords", s["status"])

        # a backing file for it
        give("#backFile", "Back_track.wav", backing)
        page.wait_for_function("/^Backing loaded/.test($('#status').textContent)")
        s = look("backing file")
        check("the backing is loaded", s["backName"] == "Back_track.wav" and not s["backClear"] and s["blob"] == "Back_track.wav" and s["dur"] == 4.0, str(s))
        check("…and it says so", s["status"] == "Backing loaded. Press Play and sing along.", s["status"])

        # keep both in the library
        js("() => $('#addLib').click()")
        page.wait_for_function("/^Added/.test($('#status').textContent)", timeout=30000)
        s = look("add to library")
        check("added with its backing", s["status"] == "Added to the library with its backing track." and s["addLib"] and s["cur"] == {"lib": True, "fromFile": False}, s["status"])
        check("…the backing keeps its file name", s["saved"]["backs"] == [["Back_track", False]] and s["saved"]["name"] == "My tune" and s["saved"]["sr"] == 24000, str(s["saved"]))

        # another backing for the library song
        give("#backFile", "Second.wav", backing)
        page.wait_for_function("/^Backing added/.test($('#status').textContent)")
        s = look("second backing")
        check("a second backing joins the song", s["backs"] == [["Back_track", False], ["Second", False]] and not s["pick"], str(s["backs"]))
        check("…and it says how to switch", s["status"] == "Backing added to this song. Switch between its 2 backings in the Kept backings menu.", s["status"])

        # Remove the backing that plays
        js("() => $('#backClear').click()")
        s = look("remove backing", 300)
        check("Remove: no backing", s["backName"] == "None loaded." and s["backClear"] and s["backLen"] is None and s["sel"] == -1, str(s))

        # a Nail the Pitch session
        give("#guideFile", "Lesson_one.ntpsession", session(), "application/octet-stream")
        page.wait_for_function("/^Ready/.test($('#status').textContent) && $('#guideName').textContent === 'Lesson_one.ntpsession'", timeout=60000)
        s = look("session file")
        check("a session: its own pitch line and recording", s["song"] == "Lesson one" and s["line"][0] == 300 and s["line"][1] == 290 and s["line"][3] == -0.08 and s["guideLen"] == [264600, 44100], str(s))
        check("…and it says what to do", s["status"] == "Ready. Load the backing track too if you have it, then press Play.", s["status"])
        check("…a new song from a file", not s["addLib"] and s["backs"] == [] and s["lyrics"] == 0 and s["pick"], str(s))

        js("() => $('#addLib').click()")
        page.wait_for_function("$('#status').textContent === 'Added to the library.'", timeout=30000)
        s = look("add without backing")
        check("added without a backing", s["saved"]["name"] == "Lesson one" and s["saved"]["backs"] == [] and s["saved"]["tt"] == 300 and s["lib"] == ["My tune", "Lesson one"], str(s["saved"]))

        # files that cannot be read
        give("#guideFile", "Broken.wav", b"not a sound at all")
        page.wait_for_function("/^Could not load/.test($('#status').textContent)")
        s = look("broken vocals file", 300)
        check("a broken vocals file is refused", s["status"].startswith("Could not load this file: ") and s["song"] == "Lesson one", s["status"])
        give("#backFile", "Broken.wav", b"not a sound at all")
        page.wait_for_function("/^Could not read/.test($('#status').textContent)")
        s = look("broken backing file", 300)
        check("a broken backing file is refused", s["status"] == "Could not read this audio file. Try an MP3, M4A or WAV file." and s["backName"] == "None loaded.", s["status"])

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    if os.environ.get("PRINT"):
        print(json.dumps(shown, ensure_ascii=False))
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
