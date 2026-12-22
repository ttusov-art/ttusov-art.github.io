"""The warm-ups: the window to choose one, the voice type, the waiting circle, three voices, and the chords on Backing.

Run from the repository folder:  python3 tests/test_warmup.py   (needs: pip install playwright)
With PRINT=1 it also prints a fingerprint of what the warm-ups made (sound, target line, lyrics), to compare two versions.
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
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        status = lambda: page.inner_text("#status")
        song = lambda: page.inner_text("#songName")

        # an empty library opens the whole-voice warm-up by itself
        page.wait_for_function("S.cur && S.cur.warmup && S.tM && S.tM.length > 0")
        check("an empty library opens a warm-up", song().startswith("Warm-up: Whole voice"), song())

        def open_warmup(id, voice="bright", kind="baritone"):
            js("([v, k]) => { localStorage.setItem('pc-warmvoice', v); localStorage.setItem('pc-warmtype', k); }", [voice, kind])
            return js("(id) => openWarmup(false, id)", id)

        for id in ("whole", "lower", "passaggio", "higher"):
            for voice in ("bright", "ah", "oo") if id == "passaggio" else ("bright",):
                ok = open_warmup(id, voice)
                prints[id + " " + voice] = js(PRINT)
                check(f"{id}, {voice}: made", ok is True and prints[id + " " + voice]["voice"][3] > 100, status())
        ends = {k: v["tM"][2:] for k, v in prints.items()}
        check("a baritone's lower register goes down to G2", ends["lower bright"][0] == 43, str(ends))
        check("…his passaggio through B3 to E4", ends["passaggio bright"][0] < 59 and 64 < ends["passaggio bright"][1] <= 67, str(ends))
        check("…his higher register up to G4", 66.5 < ends["higher bright"][1] <= 67, str(ends))
        pas = prints["passaggio bright"]
        check("the same target line in every voice", all(prints[f"passaggio {v}"]["tM"] == pas["tM"] for v in ("ah", "oo")))
        check("the voices sound different", len({json.dumps(prints[f"passaggio {v}"]["voice"]) for v in ("bright", "ah", "oo")}) == 3)
        check("about 5 minutes each", all(240 < v["tT"][1] < 330 for v in prints.values()), str([v["tT"][1] for v in prints.values()]))
        check("the beat: 120 bpm after a lead-in of 2 s", pas["beat"] == [120, 2, 2, 4], str(pas["beat"]))
        check("the chords are on Backing", pas["back"] == "Warm-up chords" and pas["backing"][3] > 10)
        open_warmup("passaggio")
        check("the same warm-up is the same every time", js(PRINT) == pas)
        check("the status says what to do", status().startswith("Press Play: listen first, then sing each line (baritone, 5 min)."), status())
        # what the voice really sings, heard by the app's own pitch finder, against the line on the graph
        off = js("""async () => { const r = await pitchLineOf(S.guideBuf, null, 'low'); let n = 0, bad = 0;
            for (let i = 0; i < r.tt.length; i++) { const k = Math.round(r.tt[i] * 100), t = S.tM[k], h = r.mm[i]; if (t !== t || h !== h || t !== Math.round(t) || S.tM[k - 12] !== t || S.tM[k + 12] !== t) continue; n++; if (Math.abs(t - h) > 0.5) bad++; }
            return [n, bad]; }""")
        check("the voice sings the notes of the line", off[0] > 1000 and off[1] < off[0] * 0.02, str(off))

        # Listen first (3.7.0): the example is on Backing only, over the chord; the graph has no target line there
        demo = js('''async () => { const l = S.lyrics[0], sr = S.backBuf.sampleRate, loud = (b, a, z) => { const d = b.getChannelData(0); let q = 0; for (let i = Math.round(a * sr); i < z * sr; i++) q += d[i] ** 2; return Math.sqrt(q / ((z - a) * sr)); };
            const r = [S.lyrics.filter(x => x.text.startsWith('Listen first')).length, l.text, S.lyrics[1].text, loud(S.guideBuf, l.t, S.lyrics[1].t), loud(S.backBuf, l.t + 1, l.t + 4), S.tM.slice(Math.round(l.t * 100), Math.round(S.lyrics[1].t * 100)).some(v => v === v)];
            let top = 0; for (const v of S.backBuf.getChannelData(0)) top = Math.max(top, Math.abs(v)); return [...r, top]; }''')
        check("every repeat starts with its example: Listen first", demo[0] == js("S.lyrics.length / 2") and demo[1] == "Listen first: “lip trill”" and demo[2] == "“lip trill” · siren", str(demo))
        js("seek(5)")
        page.wait_for_function("$('#lyrNow').textContent.startsWith('Listen first')", timeout=5000)
        check("the lyrics bar says Listen first during the example, with your line below", page.inner_text("#lyrNext") == "“lip trill” · siren", page.inner_text("#lyrNext"))
        js("seek(S.lyrics[1].t + 2)")
        page.wait_for_function("$('#lyrNow').textContent === '“lip trill” · siren'", timeout=5000)
        check("the example is on Backing, not on Voice or in the target line", demo[3] < 0.001 and demo[4] > 0.05 and not demo[5], str(demo))
        same = js('''() => { const sr = S.backBuf.sampleRate, b = S.backBuf.getChannelData(0), g = S.guideBuf.getChannelData(0), out = [];
            for (let i = 0; i < S.lyrics.length; i += 2) { const from = Math.round((S.lyrics[i + 1].t + 1.5) * sr), to = Math.round((S.lyrics[i].t + .5) * sr); let x = 0, bb = 0, gg = 0;
              for (let k = 0; k < sr * 3; k++) { x += b[to + k] * g[from + k]; bb += b[to + k] ** 2; gg += g[from + k] ** 2; } out.push(x / gg); }
            return [Math.min(...out), Math.max(...out)]; }''')
        check("every example is exactly the line you then sing", 0.8 < same[0] and same[1] < 1.2, str(same))
        check("the example over the chord is not distorted", demo[6] < 1, str(demo[6]))
        # Help in Settings names what the warm-up window offers (3.7.2: it still described the old one)
        gone = js("() => [...['Whole voice', 'Lower register', 'Passaggio', 'Higher register', 'Listen first'].filter(n => !$('#laneHint').textContent.includes(n))]")
        check("Help in Settings names every warm-up", gone == [], str(gone))
        # a slide is one breath (3.5.2): no gap and no jump in the line, no dip in the sound
        slide = js('''() => { const L = S.lyrics.filter(l => /slide|siren/.test(l.text)), sr = S.guideBuf.sampleRate, d = S.guideBuf.getChannelData(0), out = [];
            for (const l of L) { const a = l.t + 1.5, len = /siren/.test(l.text) ? 4 : 3.5; let gaps = 0, jump = 0, low = 9, high = 0;
              for (let k = Math.round((a + .05) * 100); k < (a + len - .1) * 100; k++) { if (S.tM[k] !== S.tM[k]) gaps++; else jump = Math.max(jump, Math.abs(S.tM[k + 1] - S.tM[k]) || 0); }
              for (let s = a + .15; s < a + len - .2; s += .05) { let q = 0; for (let i = 0; i < sr * .05; i++) q += d[Math.round(s * sr) + i] ** 2; q = Math.sqrt(q / (sr * .05)); low = Math.min(low, q); high = Math.max(high, q); }
              out.push([gaps, +jump.toFixed(2), +(low / high).toFixed(2)]); }
            return out; }''')
        check("slides have no gap in the line or the sound", len(slide) == 9 and all(g == 0 and j < 0.12 and r > 0.4 for g, j, r in slide), str(slide))

        # the phone: ⋯ → Warm-up opens the window; a slow piano download shows the waiting circle until the warm-up is there
        ctx = browser.new_context(**p.devices["Pixel 7"], service_workers="block")
        phone = ctx.new_page()
        phone.on("pageerror", lambda e: errors.append(str(e)))
        phone.goto(f"http://localhost:{srv.server_port}/")
        ready(phone)
        pjs = phone.evaluate
        rows = lambda: pjs("[...document.querySelectorAll('.wu-row')].map(b => [b.querySelector('b').textContent, b.querySelector('.wu-what').textContent])")
        pjs("() => { S.part = 'Tenor'; }")
        phone.evaluate("startMic()")
        phone.tap("#tabPractise")
        phone.wait_for_function("S.mode === 'practise' || !$('#dlgView').hidden")
        if pjs("!$('#dlgView').hidden"):
            phone.tap("#dlgBtns button.primary")
        phone.wait_for_function("S.mode === 'practise' && $('#dlgView').hidden")

        def window():
            phone.tap("#pracMore")
            phone.tap("#warmBtn")
            phone.wait_for_selector(".wu-row")

        window()
        check("the window: four warm-ups", [r[0] for r in rows()] == ["Whole voice", "Lower register", "Passaggio", "Higher register"], str(rows()))
        check("the voice type starts from the part", pjs("$('#warmType').value") == "tenor" and rows()[2][1] == "Through your break, D4–G4", str(rows()))
        phone.select_option("#warmType", "baritone")
        check("another voice type: other notes, and it is remembered", rows()[2][1] == "Through your break, B3–E4" and pjs("localStorage.getItem('pc-warmtype')") == "baritone", str(rows()))
        for w in (340, 360, 412):
            phone.set_viewport_size({"width": w, "height": 740})
            phone.wait_for_function("innerWidth === " + str(w))
            fit = pjs("[...document.querySelectorAll('.wu-row')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 44 && r.height < 70; }) && document.documentElement.scrollWidth <= innerWidth")
            check(f"{w} px wide: every row fits", fit)
            phone.screenshot(path=f"/tmp/warm{w}.png")
        phone.keyboard.press("Escape")
        check("Esc closes it and nothing changes", pjs("$('#dlgView').hidden") and "Whole voice" in phone.inner_text("#songName"))
        window()
        held = []
        pjs("async () => { for (const k in S.grand) delete S.grand[k]; await caches.delete('pc-grand-v1'); }")
        phone.route("**/piano/**", lambda r: held.append(r))
        phone.tap(".wu-row[data-id=passaggio]")
        phone.wait_for_selector("#busyView:not([hidden])", timeout=1000)
        check("the waiting circle shows while it is made", "Making the warm-up" in phone.inner_text("#busyText") and pjs("$('#dlgView').hidden"))
        phone.screenshot(path="/tmp/warmbusy.png")
        check("the piano is being fetched meanwhile", len(held) > 0)
        for r in held:
            r.continue_()
        phone.unroute("**/piano/**")
        phone.wait_for_selector("#busyView[hidden]", state="attached", timeout=20000)
        check("then the chosen warm-up is open", phone.inner_text("#songName") == "Warm-up: Passaggio", phone.inner_text("#songName"))
        phone.screenshot(path="/tmp/warmopen.png")
        # a warm-up is not recorded (3.5.3): no red dot, no take; your pitch is still followed
        rec = lambda: pjs("[$('#play').classList.contains('rec'), $('#play').getAttribute('aria-label')]")
        check("a warm-up: Play has no red dot", rec() == [False, "Play"], str(rec()))
        phone.wait_for_function("!!S.mic")
        phone.tap("#play")
        phone.wait_for_function("S.playing && S.pos0 != null && songTime() > 5", timeout=20000)
        check("…nothing is being recorded while it plays", pjs("S.pending.length") == 0 and not rec()[0], str(rec()))
        check("…your pitch is still followed", pjs("S.pts.length") > 0)
        phone.tap("#play")
        phone.wait_for_function("!S.playing")
        check("…and there is no take afterwards", pjs("S.takes.length") == 0)
        pjs("() => { S.cur.warmup = false; }")
        phone.tap("#tabListen")
        phone.tap("#tabPractise")
        check("anything else in Practise still records", rec() == [True, "Sing and record"], str(rec()))
        pjs("() => openWarmup(false, 'passaggio')")
        check("opening a warm-up takes the red dot away again", rec() == [False, "Play"], str(rec()))
        # something else is opened while a warm-up is made: the late warm-up is dropped, and the circle goes
        late = pjs("async () => { const w = openWarmup(false, 'higher'); await new Promise(r => setTimeout(r, 10)); S.guideBuf = S.backBuf; return [await w, $('#busyView').hidden]; }")
        check("a warm-up that is no longer wanted is dropped", late == [False, True] and "Passaggio" in phone.inner_text("#songName"), str(late))
        phone.set_viewport_size({"width": 340, "height": 740})
        phone.wait_for_function("innerWidth === 340")
        cut = pjs("""async () => { const bad = [], c = document.createElement('canvas').getContext('2d'), el = $('#songName');
            await document.fonts.ready;
            for (const id of ['whole', 'lower', 'passaggio', 'higher']) { await openWarmup(false, id); if (el.scrollWidth > el.clientWidth) bad.push(el.textContent);
              c.font = "700 20px 'Bricolage Grotesque'"; for (const l of S.lyrics) if (c.measureText(l.text).width > 270) bad.push(l.text); }
            return bad; }""")
        check("340 px wide: titles and exercise lines are not cut", cut == [], str(cut))
        phone.screenshot(path="/tmp/warm340open.png")
        ctx.close()
        open_warmup("passaggio")

        # changing the voice in Settings while the warm-up plays: it is made again and goes on at the same place
        js("() => { localStorage.setItem('pc-warmvoice', 'bright'); seek(30); play(); }")
        page.wait_for_function("S.playing")
        js("() => { const s = $('#warmVoice'); s.value = 'oo'; s.dispatchEvent(new Event('change')); }")  # Settings is closed
        page.wait_for_function("S.playing && /Warm-up voice: /.test($('#status').textContent)", timeout=20000)
        check("a new voice goes on at the same place", 29 < js("songTime()") < 40 and js("localStorage.getItem('pc-warmvoice')") == "oo", str(js("songTime()")))
        check("…with the same warm-up", song() == "Warm-up: Passaggio", song())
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
