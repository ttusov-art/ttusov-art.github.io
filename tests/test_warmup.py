"""The warm-up: made by the app for the part's range, with syllables of the day, three voices and the app's own part on Backing.

Run from the repository folder:  python3 tests/test_warmup.py   (needs: pip install playwright)
With PRINT=1 it also prints a fingerprint of what the warm-up made (sound, target line, lyrics), to compare two versions
of the code on the same day (the syllables change every day).
"""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

# what a warm-up made: sizes and sums of the sound, the target line, lyrics, beat (rounded, so it is the same on every run)
PRINT = """() => {
  const sum = (b) => { if (!b) return null; const d = b.getChannelData(0); let a = 0, q = 0; for (const v of d) { a += Math.abs(v); q += v * v; } return [b.length, b.sampleRate, +a.toFixed(1), +q.toFixed(1)]; };
  let n = 0, m = 0; for (const v of S.tM) if (v === v) { n++; m += v; }
  return { name: $('#songName').textContent, voice: sum(S.guideBuf), backing: sum(S.backBuf), tT: [S.tT.length, +S.tT[S.tT.length - 1].toFixed(2)],
           tM: [n, +m.toFixed(1), Math.min(...[...S.tM].filter(v => v === v)), Math.max(...[...S.tM].filter(v => v === v))],
           lyrics: S.lyrics.map(l => [l.t, l.text]), beat: [S.beat.bpm, S.beat.offset, S.beat.bar, S.beat.bpb], back: $('#backName').textContent };
}"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    prints = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        status = lambda: page.inner_text("#status")

        # an empty library opens the warm-up by itself
        page.wait_for_function("S.cur && S.cur.warmup && S.tM && S.tM.length > 0")
        check("an empty library opens the warm-up", page.inner_text("#songName").startswith("Warm-up"), page.inner_text("#songName"))

        def open_warmup(part, voice="bright"):
            js("([p, v]) => { S.part = p; localStorage.setItem('pc-warmvoice', v); }", [part, voice])
            ok = js("() => openWarmup(false)")
            page.wait_for_function("S.cur && S.cur.warmup")
            return ok

        for part in ("Bass", "Tenor", "Alto 1", "Soprano 1"):
            for voice in ("bright", "ah", "oo"):
                ok = open_warmup(part, voice)
                prints[part + " " + voice] = js(PRINT)
                check(f"{part}, {voice}: made", ok is True and prints[part + " " + voice]["voice"] is not None, status())

        low, high = prints["Bass bright"], prints["Soprano 1 bright"]
        check("low and high voices are an octave apart", abs(high["tM"][1] / high["tM"][0] - low["tM"][1] / low["tM"][0] - 12) < 0.01, f"{low['tM']} {high['tM']}")
        check("the range of the low warm-up", low["tM"][2:] == [45, 60], str(low["tM"]))
        check("the same target line in every voice", all(prints[f"Bass {v}"]["tM"] == low["tM"] for v in ("ah", "oo")))
        check("the voices sound different", len({json.dumps(prints[f'Bass {v}']['voice']) for v in ('bright', 'ah', 'oo')}) == 3)
        check("about 3½ minutes", 190 < low["tT"][1] < 240, str(low["tT"]))
        lines = [t for _, t in low["lyrics"]]
        check("one lyric line per exercise", len(lines) == 9 + 6 + 2 + 4, str(len(lines)))
        check("ends with the harmony exercises", "two parts" in lines[-3] and "chord tones" in lines[-1], lines[-1])
        check("the beat: 120 bpm after a lead-in of 2 s", low["beat"] == [120, 2, 2, 4], str(low["beat"]))
        check("the chords are on Backing", low["back"] == "Warm-up chords" and low["backing"] is not None)
        check("the status names the syllables", "scales on “" in status() and "Press Play and sing along." in status(), status())
        check("the name says low or high", low["name"].startswith("Warm-up (low") and high["name"].startswith("Warm-up (high"), low["name"])
        again = open_warmup("Bass") and js(PRINT)
        check("the same all day", again == low)

        # changing the voice in Settings while the warm-up plays: it is made again and goes on at the same place
        js("() => { localStorage.setItem('pc-warmvoice', 'bright'); seek(30); play(); }")
        page.wait_for_function("S.playing")
        js("() => { const s = $('#warmVoice'); s.value = 'oo'; s.dispatchEvent(new Event('change')); }")  # Settings is closed
        page.wait_for_function("S.playing && /Warm-up voice: /.test($('#status').textContent)", timeout=20000)
        check("a new voice goes on at the same place", 29 < js("songTime()") < 40 and js("localStorage.getItem('pc-warmvoice')") == "oo", str(js("songTime()")))
        js("stop()")
        check("the voice is remembered", js("$('#warmVoice').value") == "oo")

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    if os.environ.get("PRINT"):
        print(json.dumps(prints, ensure_ascii=False, sort_keys=True))
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
