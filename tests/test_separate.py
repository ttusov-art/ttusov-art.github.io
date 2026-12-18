"""Separating a new song (moderator): the model download and its errors, the separation engine's messages, the result
(vocals as the guide, the rest as the backing), keeping it in the library with the set-up guide, Cancel, and a stop with an error.

No real model and no real separation: a made-up model file is put where the app keeps the downloaded one, and a small
stand-in engine (vocals = half of the song) replaces the real one. Nothing is downloaded: the model addresses answer 404.

Run from the repository folder:  python3 tests/test_separate.py   (needs: pip install playwright)
With PRINT=1 it also prints what the screen showed after each step, to compare two versions of the code.
"""
import functools
import io
import json
import math
import os
import struct
import threading
import wave
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready


def song_wav():
    """4 s of a made-up tune, stereo, 44.1 kHz"""
    sr, notes = 44100, [220.0, 246.9, 261.6, 293.7]
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        frames = bytearray()
        for i in range(sr * 4):
            v = int(9000 * math.sin(2 * math.pi * notes[i // sr] * i / sr))
            frames += struct.pack("<hh", v, v)
        w.writeframes(bytes(frames))
    return out.getvalue()


# stand-in engines: a good one, one that never answers (for Cancel), one that fails
ENGINE = {
    "good": """onmessage = (e) => { const d = e.data; postMessage({ type: 'mode', mode: 'cpu' }); postMessage({ type: 'progress', p: 0.5 });
  const L = new Float32Array(d.L), R = new Float32Array(d.R), VL = L.map((x) => x * 0.5), VR = R.map((x) => x * 0.5);
  postMessage({ type: 'done', VL: VL.buffer, VR: VR.buffer }, [VL.buffer, VR.buffer]); };""",
    "slow": "onmessage = () => { postMessage({ type: 'mode', mode: 'gpu' }); };",
    "fails": "onmessage = () => { postMessage({ type: 'error', msg: 'the engine broke' }); };",
}

# what the separation box and the app hold now (the time it took is left out: it changes)
SHOWN = """async () => {
  const sum = (b) => { if (!b) return null; let a = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const v of b.getChannelData(c)) a += Math.abs(v); return [b.numberOfChannels, b.length, b.sampleRate, +a.toFixed(0)]; };
  let n = 0, m = 0; for (const v of S.tM || []) if (v === v) { n++; m += v; }
  const lib = await libList(), last = lib.length ? await libGet(lib[lib.length - 1].id) : null;
  return {
    box: $('#sepBox').hidden, name: $('#sepName').textContent, text: $('#sepText').textContent.replace(/Done in [^.]+\\./, 'Done in ….'),
    fill: $('#sepFill').style.width, engine: [$('#engine').hidden, $('#engine').textContent, $('#engine').classList.contains('gpu')],
    cancel: $('#sepCancel').hidden, fileOff: $('#sepFile').disabled, status: $('#status').textContent, song: $('#songName').textContent,
    backName: $('#backName').textContent, addLib: $('#addLib').hidden, cur: S.cur ? { lib: S.cur.libId != null, fromFile: S.cur.fromFile } : null,
    guide: sum(S.guideBuf), backing: sum(S.backBuf), line: [S.tT ? S.tT.length : null, n, +m.toFixed(0)], setup: S.setup, guideBox: $('#setupBox').hidden,
    backs: S.curBacks.map((b) => [b.name, b.sep]), sel: S.curBackSel, worker: !!S.sep.worker,
    lib: lib.map((x) => x.name + ' | ' + x.part),
    saved: last && { name: last.name, sr: last.sr, dur: +last.dur.toFixed(2), pcm: last.pcm.byteLength, backs: (last.backs || []).map((b) => [b.name, b.sep, b.blob.type]), setup: last.setup || null },
  };
}"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    shown = []
    tune = song_wav()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors, asked = [], []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))

        # the model is never downloaded: every address answers 404, the second one a file of the wrong size
        def model_route(route):
            asked.append(route.request.url.split("/")[-1])
            if "Politrees" in route.request.url:
                route.fulfill(status=200, body=b"x" * 1000)
            else:
                route.fulfill(status=404, body=b"")

        page.route("**/huggingface.co/**", model_route)
        page.route("**/voc_ft.part*.wasm", model_route)
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")
        js("() => localStorage.setItem('pc-owner-parts', JSON.stringify([S.part]))")

        def look(step):
            s = js(SHOWN)
            shown.append([step, s])
            return s

        def engine(kind):
            js("(src) => { document.getElementById('sepWorkerSrc').textContent = src; }", ENGINE[kind])

        def separate(name):
            page.set_input_files("#sepFile", {"name": name, "mimeType": "audio/wav", "buffer": tune})

        def finished():
            page.wait_for_function("!$('#sepFile').disabled", timeout=60000)
            wait(300)

        # 1. no model yet, and it cannot be downloaded
        engine("good")
        separate("Morning_song.wav")
        finished()
        s = look("model cannot be downloaded")
        check("the download is refused with a reason", s["text"] == "Separation stopped: the separation model could not be downloaded (unexpected file size). Check the internet connection and try again." and s["cancel"], s["text"])
        check("…it tried both addresses and the parts next to the page", asked[:2] == ["UVR-MDX-NET-Voc_FT.onnx", "UVR-MDX-NET-Voc_FT.onnx"] and "voc_ft.part0.wasm" in asked, str(asked))
        check("the name from the file", s["name"] == "Morning song", s["name"])

        # a made-up model where the app keeps the downloaded one
        js("async () => { const { filePut } = await import('/js/storage.js'); await filePut('voc_ft_v1', new Blob([new Uint8Array(66762490)])); }")

        # 2. a separation that works, kept in the library
        asked.clear()
        separate("Morning_song.wav")
        finished()
        s = look("separated and kept")
        check("done, saved in the library", s["text"] == "Done in …. Vocals and backing saved in the library." and s["fill"] == "100%" and s["cancel"], s["text"])
        check("nothing downloaded: the kept model is used", asked == [], str(asked))
        check("the engine is named", s["engine"] == [False, "Using processor only", False], str(s["engine"]))
        check("vocals guide, the rest is the backing", s["guide"][0] == 1 and s["backing"][0] == 2 and s["guide"][1] == s["backing"][1], str(s))
        check("a pitch line was found", s["line"][1] > 100, str(s["line"]))
        check("in the library, with its backing", s["saved"]["name"] == "Morning song" and s["saved"]["backs"] == [["Morning song backing", True, "audio/mpeg"]] and s["backs"] == [["Morning song backing", True]], str(s["saved"]))
        check("the set-up guide starts", s["setup"] == {} and s["saved"]["setup"] == {} and not s["guideBox"], str(s["setup"]))
        check("the status says what is next", s["status"] == "Ready. The separated vocals are the guide and the rest of the song is the backing. Next: add the lyrics (see Set up this song in Admin).", s["status"])

        # 3. the same without keeping it
        js("() => { $('#keepLib').checked = false; }")
        separate("Evening.wav")
        finished()
        s = look("separated, not kept")
        check("not kept: Add to library is offered", s["text"] == "Done in …." and not s["addLib"] and s["cur"] == {"lib": False, "fromFile": True}, str(s["cur"]))
        check("…only for this time", s["backName"] == "Backing from the separation (this time only)" and s["status"].endswith(" Press Play.") and len(s["lib"]) == 1, s["status"])
        js("() => { $('#keepLib').checked = true; }")

        # 4. Cancel while it works
        engine("slow")
        separate("Night.wav")
        page.wait_for_function("$('#engine').textContent === 'Using graphics card'")
        s = look("working")
        check("while it works: Cancel shown, the file button off", not s["cancel"] and s["fileOff"] and s["worker"] and s["engine"] == [False, "Using graphics card", True], str(s))
        js("() => $('#sepCancel').click()")
        finished()
        s = look("cancelled")
        check("cancelled", s["text"] == "Cancelled." and s["cancel"] and not s["worker"] and s["fill"] == "0%" and len(s["lib"]) == 1, s["text"])

        # 5. the engine fails
        engine("fails")
        separate("Night.wav")
        finished()
        s = look("engine fails")
        check("a failed engine: stopped, with its reason", s["text"] == "Separation stopped: the engine broke." and s["cancel"] and not s["worker"], s["text"])

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    if os.environ.get("PRINT"):
        print(json.dumps(shown, ensure_ascii=False))
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
