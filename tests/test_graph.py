"""The pitch graph and the overview below it: what is drawn where, light and dark, zoom, speed. Made-up songs only.

Run from the repository folder:  python3 tests/test_graph.py   (needs: pip install playwright)
Colours are compared with the page's own colours, so a new look does not break this test.
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready

# x of a song time and y of a note, as the graph should place them (44 px of note names, the playhead at 30 %)
HELP = """window.T = {
  cv: document.querySelector('#lane'), ov: document.querySelector('#ovw'),
  x: (t) => 44 + (T.cv.clientWidth - 44) * 0.3 + (t - S.pos) * (T.cv.clientWidth - 44) / S.win,
  y: (m) => { const h = T.cv.clientHeight, r = (h - 8) / (S.view.hi - S.view.lo + 1); return 4 + (S.view.hi + 0.5 - m) * r; },
  css: (name) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); },
  // is this colour within d pixels of the point?
  near: (cv, x, y, name, d = 1) => { const k = cv.width / cv.clientWidth, w = T.css(name), a = cv.getContext('2d').getImageData((x - d) * k, (y - d) * k, 2 * d * k + 1, 2 * d * k + 1).data;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - w[0]) + Math.abs(a[i + 1] - w[1]) + Math.abs(a[i + 2] - w[2]) < 24) return true; return false; },
  lane: (t, m, name, d) => T.near(T.cv, T.x(t), T.y(m), name, d),
  rgb: (x, y) => { const k = T.cv.width / T.cv.clientWidth; return [...T.cv.getContext('2d').getImageData(x * k, y * k, 1, 1).data]; },
  // the target line is see-through green-blue; everything behind it is grey
  note: (t, m) => { const c = T.rgb(T.x(t), T.y(m)); return c[1] - c[0] > 40; },
  pic: (cv = T.cv) => cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data,
  // which columns changed, in CSS pixels: [first, last] or null
  changed: (run, cv = T.cv, from = 0) => { const a = T.pic(cv); run(); draw(); const b = T.pic(cv), W = cv.width, k = W / cv.clientWidth; let lo = 1e9, hi = -1;
    for (let i = 0; i < a.length; i += 4) { const x = (i / 4) % W; if (x / k < from) continue; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) { if (x < lo) lo = x; if (x > hi) hi = x; } }
    return hi < 0 ? null : [lo / k, hi / k]; },
}"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        ctx = browser.new_context(viewport={"width": 1000, "height": 900}, device_scale_factor=2, color_scheme="light")
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        page.evaluate(SONG, ["Morning", 0])
        js = page.evaluate
        js("libMeta().then(l => openLibSong(l[0].id))")
        page.wait_for_function("S.beat && S.mkey", timeout=40000)
        page.wait_for_timeout(1200)
        js(HELP)
        close = lambda got, want, tol=2.5: got is not None and all(abs(g - w) <= tol for g, w in zip(got, want))
        js("S.beat = { bpm: 120, offset: 0, auto: false }; S.win = 8; S.timMarks = 'off'; seek(10)")
        # the song: a new note every half second; from 10.5 s C3 (48), from 11 s E3 (52)
        tune = [48, 52, 55, 48, 50, 52, 53, 55, 57, 59, 60, 48]
        note = lambda t: tune[int(t * 2 + 1e-6) % 12]

        # ---------- the graph ----------
        for mode, flag in (("from saved pieces", "false"), ("drawn live", "true")):
            js(f"S.noStrip = {flag}; draw()")
            bad = [t for t in (8.25, 9.25, 10.75, 12.25, 14.25) if not js("([t, m]) => T.note(t, m)", [t, note(t)])]
            check(f"the notes are where they belong ({mode})", not bad, str(bad))
        js("S.noStrip = false; draw()")
        check("the playhead at 30 %", js("T.near(T.cv, 44 + (T.cv.clientWidth - 44) * 0.3, 6, '--warm')"))
        check("the target note is lit on the keys", js("(m) => T.near(T.cv, 1, T.y(m), '--accent')", note(10)) and not js("T.near(T.cv, 1, T.y(60), '--accent')"))
        js("S.win = 4; draw()")
        check("zoomed in: the notes move apart", js("([t, m]) => T.note(t, m)", [12.25, note(12.25)]))
        js("S.win = 8; draw()")
        beats = js("(() => { const y = T.y(S.view.hi), sum = (x) => { let d = 999; for (let q = -1; q <= 1.5; q += 0.5) { const c = T.rgb(x + q, y); d = Math.min(d, c[0] + c[1] + c[2]); } return d; }; const plain = sum(T.x(12.1)); return [12.5, 13, 13.4].map(t => plain - sum(T.x(t)) > 40); })()")
        check("a line on every beat", beats == [True, True, False], str(beats))
        got = js("T.changed(() => { S.beat = { bpm: 120, offset: 0, auto: false, changes: [{ t: 12, bpm: 90, bar: null }] }; }, T.cv, 44)")
        check("a tempo change shows its line from there on", got is not None and abs(got[0] - js("T.x(12)")) < 3, str([got, js("T.x(12)")]))
        js("S.beat = { bpm: 120, offset: 0, auto: false }; draw()")

        got = js("T.changed(() => { S.loop.a = 11; S.loop.b = 13; S.loop.on = true; }, T.cv, 44)")
        want = js("[T.x(11), T.x(13)]")
        check("the loop is shaded between A and B, with its handles", got and want[0] - 30 < got[0] < want[0] - 5 and want[1] + 5 < got[1] < want[1] + 30, str([got, want]))
        js("S.loop.a = S.loop.b = null; S.loop.on = false; draw()")

        voice = "S.pts = [[8, 'good'], [8.7, 'near'], [9.4, 'off']].flatMap(([t, c]) => Array.from({ length: 30 }, (_, i) => ({ t: t + i / 60, m: 61, c })))"
        js(f"{voice}; draw()")  # stopped: your line is shown (3.2.26)
        grades = [js("([t, c]) => T.lane(t, 61, c)", [t, c]) for t, c in ((8.2, "--good"), (8.9, "--near"), (9.6, "--off"))]
        check("your voice in the colours of its grade", all(grades), str(grades))
        check("gaps in your voice stay gaps", not js("T.lane(8.59, 61, '--good', 0.5) || T.lane(8.59, 61, '--near', 0.5)"))
        js("S.playing = true; draw()")
        check("while the song plays it is hidden: only the dot (3.2.26)", not js("T.lane(8.2, 61, '--good')"))
        js("S.playing = false; draw()")
        js("S.pts = []")
        check("paused with the microphone on: a dot at the playhead", js("(() => { S.live = 55.0; draw(); return ['--you-idle', '--good', '--near', '--off'].some(c => T.near(T.cv, T.x(S.pos) + 4, T.y(55), c)); })()"))
        js("S.live = NaN; draw()")

        js("S.timMarks = 'detailed'; S.tim.res = new Map(S.onsets.map((o, i) => [i, { off: 0.4, g: 'off' }])); draw()")
        on = js("(() => { const o = S.onsets.find(o => o.t > 11); return T.lane(o.t, o.m, '--off'); })()")
        check("note starts you came in late on are marked", on)
        js("S.timMarks = 'off'; S.tim.res = new Map(); draw()")

        # ---------- lyrics on the graph ----------
        js("S.lyrics = [{ t: 9, text: 'first line of words' }, { t: 12, text: 'second' }, { t: 12.2, text: 'close' }]; draw()")
        # since 3.2.14 the labels show only while editing or timing (to drag them); the lyrics bar shows the words otherwise
        check("while playing, no lyric labels on the graph", js("S.lyrHits.length") == 0, str(js("S.lyrHits")))
        js("S.editMode = true; draw()")
        hits = js("S.lyrHits.map(h => [h.i, h.x, h.x1])")
        js("S.editMode = false; draw()")
        check("each lyric line starts at its time", [h[0] for h in hits] == [0, 1, 2] and close([h[1] for h in hits], js("[T.x(9), T.x(12), T.x(12.2)]")), str(hits))
        check("its label fits before the next line", hits[0][2] < hits[1][1] + 1 and hits[1][2] <= hits[2][1] + 1, str(hits))
        js("seek(4)")
        js("seek(10); S.lyrShow = false; draw()")
        js("S.lyrShow = true; draw()")

        # ---------- editing ----------
        js("S.edSnap = null; $('#editBtn').click()")
        page.wait_for_timeout(100)
        js("S.sel = null; seek(10)")
        got = js("T.changed(() => { S.sel = { a: 11, b: 12, m: 50 }; updateSelInfo(); }, T.cv, 44)")
        check("the selection is marked", close(got, js("[T.x(11) - 4, T.x(12) + 5]"), 3), str(got))
        js("S.sel = { a: 10.5, b: 11, m: 50 }; $('#edUp').click()")
        check("an edit shows at once", js("([t, m]) => T.note(t, m)", [10.75, note(10.75) + 1]))
        js("$('#edUndo').click(); S.sel = null; S.edSnap = null; $('#editBtn').click()")
        page.wait_for_timeout(100)
        js("seek(10)")
        check("after the editor the saved pieces are up to date", js("([t, m]) => T.note(t, m)", [10.75, note(10.75)]))

        # ---------- the overview ----------
        at = "((t) => t / S.dur * T.ov.clientWidth)"
        check("the overview shows the playhead", js(f"T.near(T.ov, {at}(10), 17, '--warm')"))
        got = js("T.changed(() => seek(50), T.ov)")
        check("and the part you see", got and abs(got[1] - js(f"{at}(50 + 8 * 0.7)")) < 3, str(got))
        box = page.locator("#ovw").bounding_box()
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + 10)
        check("a click jumps there", abs(js("S.pos") - 30) < 0.3, str(js("S.pos")))
        page.mouse.move(box["x"] + box["width"] / 4, box["y"] + 10)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * 0.75, box["y"] + 10)
        page.mouse.up()
        check("dragging moves along", abs(js("S.pos") - 45) < 0.3, str(js("S.pos")))

        # ---------- screen and colours ----------
        js("seek(10)")
        page.set_viewport_size({"width": 600, "height": 900})
        page.wait_for_timeout(300)
        check("a narrower screen", js("T.cv.width === T.cv.clientWidth * 2") and js("([t, m]) => T.note(t, m)", [10.75, note(10.75)])
              and js(f"T.ov.width === T.ov.clientWidth * 2 && T.near(T.ov, {at}(10), 17, '--warm')"))
        light = js("T.css('--lane-bg')")
        page.emulate_media(color_scheme="dark")
        page.wait_for_timeout(300)
        check("dark mode repaints everything", js("T.css('--lane-bg')") != light and js("([t, m]) => T.note(t, m)", [10.75, note(10.75)]) and js("T.near(T.cv, T.x(13.3), T.y(60), '--lane-bg')"))
        page.emulate_media(color_scheme="light")
        page.set_viewport_size({"width": 1000, "height": 900})
        page.wait_for_timeout(300)

        # ---------- speed: at a phone's size, twice as sharp ----------
        # (a big window this sharp is slower: above about 32 MB of saved pieces Chrome draws them at once, see TODO, Ideas; 3.14.0)
        page.set_viewport_size({"width": 412, "height": 839})
        page.wait_for_timeout(500)
        slow = ctx.new_cdp_session(page)
        slow.send("Emulation.setCPUThrottlingRate", {"rate": 4})
        ms = js("""async () => { const ts = []; S.pts = Array.from({ length: 3600 }, (_, i) => ({ t: i / 60, m: 50, c: 'good' }));
            for (let k = 0; k < 200; k++) { await new Promise(requestAnimationFrame); S.pos = 2 + k * 0.03; const a = performance.now(); draw(); ts.push(performance.now() - a); }
            S.pts = []; return ts.sort((a, b) => a - b)[100]; }""")
        slow.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        check("a frame is drawn in less than 8 ms with a 4 times slower processor", ms < 8, f"{ms:.1f} ms")

        # ---------- bugs found while moving (17/12/2026, fixed in 3.0.14) ----------
        js("S.beat = null; seek(10)")
        got = js("""(() => { const right = () => { const a = T.pic(T.ov), W = T.ov.width; let r = 0; for (let i = 0; i < a.length; i += 4) { const x = (i / 4) % W, y = Math.floor(i / 4 / W); if (y > 10 && a[i + 3] > 60 && x > r) r = x; } return r / W; };
            const before = right(); S.dur = 120; draw(); const after = right(); S.dur = 60; draw(); return [before, after]; })()""")
        check("the overview follows when a longer backing makes the song longer", got[0] > 0.9 and got[1] < 0.6, str(got))

        page.set_viewport_size({"width": 412, "height": 900})
        page.wait_for_timeout(300)
        got = js("""[26, 27, 28].map(t => { S.win = 30; S.lyrShow = false; S.beat = { bpm: 120, offset: 0, auto: false, changes: [{ t, bpm: 90, bar: null }] }; S.pos = t - 6;
            const n = (live) => { S.noStrip = live; draw(); const k = 2, a = T.cv.getContext('2d').getImageData((T.x(t) + 4) * k, 2 * k, 50 * k, 12 * k).data, w = T.css('--accent'); let c = 0;
              for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - w[0]) + Math.abs(a[i + 1] - w[1]) + Math.abs(a[i + 2] - w[2]) < 90) c++; return c; };
            const r = n(false) / n(true); S.noStrip = false; return r; })""")
        check("the tempo label is never cut off", all(x > 0.9 for x in got), str(got))
        js("S.win = 8; S.lyrShow = true; S.beat = null; draw()")

        n = len(errors)
        js("""(() => { S.editMode = true; S.lyrics = [{ t: 12, text: 'gone' }]; seek(10); const x = S.lyrHits[0].x; S.lyrics = []; draw(); const r = T.cv.getBoundingClientRect();
            for (const type of ['pointerdown', 'pointerup']) T.cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + x + 3, clientY: r.top + 10, pointerId: 1, pointerType: 'mouse', button: 0, bubbles: true, cancelable: true })); S.editMode = false; })()""")
        page.wait_for_timeout(100)
        check("a click where a removed lyric line was does nothing strange", len(errors) == n and js("!S.lyrDrag"), str(errors[n:]))
        del errors[n:]

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
