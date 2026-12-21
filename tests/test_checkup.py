"""The result after a run and the check-up: note starts on time, the sections to work on, listening, looping, saving, history.

Run from the repository folder:  python3 tests/test_checkup.py   (needs: pip install playwright)
Made-up songs. The pretend microphone sings along with the target line (singer); longer runs are written straight into S.pts (sung).
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from helpers import actions, tab
from test_offline import ROOT, Site, check, failed, ready
from test_takes import FAKE, SOUNDING

# the pretend singer: the target note, `cents` off and `late` seconds behind; silent where the tune rests
SINGER = """window.singer = (cents, late = 0) => { clearInterval(window.SINGING); window.SINGING = setInterval(() => {
    if (!S.mic || !S.playing) return; const m = window.noteAt(songTime() - late * S.rate), c = S.ctx.currentTime;
    if (!isNaN(m)) OSC.frequency.setValueAtTime(440 * 2 ** ((m + cents / 100 - 69) / 12), c); VOICE.gain.setValueAtTime(isNaN(m) ? 0 : 0.3, c); }, 8); };
  window.noteAt = (t) => { const i = Math.round(t * 100); return S.tM && i >= 0 && i < S.tM.length ? S.tM[i] : NaN; };
  // a whole run at once: each range [from, to, cents off, seconds late] is sung, the rest is silent
  window.sung = (ranges, from = 0, to = 60) => { S.pts = []; S.timStat = { n: 0, good: 0, sum: 0, list: [] }; S.stat = { n: 0, hit: 0, sum: 0 };
    for (let t = from; t < to; t += 0.0167) { const r = ranges.find((x) => t >= x[0] && t < x[1]), m = r ? noteAt(t - r[3]) + r[2] / 100 : NaN, tg = noteAt(t);
      const d = (m - tg) * 100, c = isNaN(d) ? null : Math.abs(d) <= 50 ? 'good' : Math.abs(d) <= 100 ? 'near' : 'off';
      S.pts.push({ t, m, c }); if (c) { S.stat.n++; S.stat.sum += d; if (c === 'good') S.stat.hit++; } }
    for (const o of S.onsets) { const r = ranges.find((x) => o.t >= x[0] && o.t < x[1]); if (!r) continue; S.timStat.n++; S.timStat.sum += r[3]; if (Math.abs(r[3]) <= 0.08) S.timStat.good++; S.timStat.list.push({ t: o.t, off: r[3] }); }
    S.runFrom = from; S.runTo = to; };"""
LYRICS = [(1, "First line"), (6, "Second line"), (12, "Third line"), (20, "Fourth line"), (30, "Fifth line"), (40, "Sixth <line>")]
SECTIONS = {"Intro": 0, "Verse": 1, "Chorus": 3, "Outro": 5}


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(FAKE.replace("window.VOICE = g;", "window.VOICE = g; window.OSC = o;"))
        page.add_init_script(SINGER)
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.part = 'Tenor'; S.toneSound = 'tone'")
        for k, name in enumerate(("Morning", "Evening")):
            js(SONG, [name, 2 * k])
        js("""async ([ly, sec]) => { for (const x of await libList()) { const s = await libGet(x.id); s.uid = 'u-' + s.name; s.lyrics = ly.map(([t, text]) => ({ t, text }));
              s.sheet = { title: '', cols: ['Tenor'], rows: ly.map(([t, text], i) => ({ label: Object.keys(sec).find(k => sec[k] === i) || null, cells: [text] })) }; await libPutRaw(s); } }""", [LYRICS, SECTIONS])
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        status = lambda: page.inner_text("#status")
        seen = lambda sel: js("(s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; }", sel)
        report = lambda: page.inner_text("#anaBox")
        items = lambda: js("[...document.querySelectorAll('#anaBox .ck-item b')].map(b => b.textContent)")
        loop = lambda: js("[S.loop.a, S.loop.b, S.loop.on]")
        hist = lambda: js("JSON.parse(localStorage.getItem('pc-checkups') || '{}')")

        press, say, open_song = actions(js, wait, ids)

        def run(ranges, a=0, b=60, full=True):
            js("([r, a, b]) => sung(r, a, b)", [ranges, a, b])
            js("([a, b, f]) => checkReport(a, b, f)", [a, b, full])

        open_song("Morning")
        tab(page, "practise")  # the last run and the check-up's report are in the Practise tab
        js("S.delay = 0.08; S.pdelay = 0; S.fbLevel = 'normal'")
        # ---------- note starts ----------
        on = js("S.onsets.map(o => [Math.round(o.t * 100) / 100, o.m, o.kind])")
        check("note starts of the tune", on[:4] == [[1, 55, "entry"], [1.5, 48, "change"], [2, 50, "change"], [2.5, 52, "change"]] and len(on) == 107, f"{on[:4]} {len(on)}")

        # ---------- a real run ----------
        js("singer(0)")
        js("seek(0.9)")
        press("#play")
        wait(6500)
        press("#play")
        tim = js("S.timStat")
        check("singing along: the note starts are scored", 8 <= tim["n"] <= 12 and all(x["off"] is None or abs(x["off"]) < 0.15 for x in tim["list"]), str(tim))
        # 3.2.31: no Last run panel any more; a run is looked at as a recording, with its insights under the open take
        check("after a run: no Last run panel", not seen("#result"))
        # the take of that run, as REC keeps it (endTake): its pitch line and its note starts, with made-up sound
        TAKE = """(no) => { const a = 0.9, b = S.pts.length ? S.pts[S.pts.length - 1].t : 7, tim = new Map(S.timStat.list.filter(x => x.t >= a && x.t <= b).map(x => [x.t, x.off]));
          S.takes.push({ no, song: $('#songName').textContent, part: S.curPart || S.part, song0: a, song1: b, rate: 1, delay: S.delay, delay0: S.delay, score: null,
            pts: S.pts.filter(p => p.t >= a && p.t <= b).map(p => ({ ...p })), tim: [...tim].map(([t, off]) => ({ t, off })), data: new Float32Array(48000 * (b - a)), sr: 48000 });
          renderTakes(); $('#takesPanel').open = true; openTake(S.takes[S.takes.length - 1]); }"""
        js(TAKE, 91)
        ins = lambda: js("($('.take.open .take-ins') || {}).innerText || ''")
        rows = js("[...document.querySelectorAll('.take.open .ins-row')].map(r => [r.querySelector('.ins-k').textContent, r.querySelector('b').textContent, r.className])")
        check("an open take: one summary, Pitch and Timing, each with its number and a grade colour (3.2.35)", [r[0] for r in rows] == ["Pitch", "Timing"] and all(r[1].endswith("%") and " g-" in r[2] for r in rows) and "on pitch · steady" in ins() and "of note starts on time" in ins(), f"{rows} {ins()[:200]}")
        check("no Loop it, no separate numbers or sections button any more", not js("[...document.querySelectorAll('.take.open button')].some(b => /Loop it|numbers|Which sections/.test(b.textContent))"))
        check("the row in the list says the same % on pitch", rows[0][1] in js("$('.take.open .take-open span').textContent"), js("$('.take.open .take-open span').textContent"))
        press("#studyClose")
        js("singer(0, 0.25)")
        js("seek(0)")
        press("#play")
        wait(7500)
        press("#play")
        js("S.timStat.list.forEach(x => { if (x.off != null) x.off = 0.25; })")  # late by the same amount everywhere
        js(TAKE, 92)
        check("always late by the same amount: the take offers to correct the delay", seen(".take.open .fix-delay") and page.inner_text(".take.open .fix-delay").startswith("Add ") and "to Delay compensation" in page.inner_text(".take.open .fix-delay"), ins())
        tm = js("$('.take.open .ins-row:nth-child(2) .ins-t').textContent")
        check("late everywhere: the timing line says which way and how much", "mostly late, about 250 ms" in tm, tm)
        press(".take.open .fix-delay")
        check("one tap does it", js("S.delay") > 0.2 and "Delay compensation is now" in page.inner_text(".take.open .fix-delay"), str(js("S.delay")))
        wait(400)
        tm = js("$('.take.open .ins-row:nth-child(2) .ins-t').textContent")
        check("and the take follows: no longer late", "mostly late" not in tm and "Delay compensation is now" not in ins(), tm)
        js("S.delay = 0.08")
        press("#studyClose")
        js("localStorage.removeItem('pc-checkups'); singer(0)")

        # ---------- the report ----------
        run([[1, 12, 0, 0], [12, 20, -70, 0], [20, 40, 0, 0], [40, 60, 80, 0]])
        check("sections, worst first", items() == ["1. Outro 0:40–1:00", "2. Verse 0:06–0:20"] and "Good run" not in report() and "2 of 4 sections solid" in report(), f"{items()} {report()[:120]}")
        check("in words: which way and how much", "A bit sharp (about 80 cents high)" in report() and "A bit flat" in report(), report())
        check("the hardest line of a section", "Hardest line: “Third line” (0:12)" in report(), report())
        check("the title of a whole check-up", page.inner_text("#result h2") == "Check-up")
        press("#ckNums")
        check("its numbers open under the link", seen("#ckNumsBox #resultText") and page.inner_text("#ckNums") == "Hide the numbers")
        press("#ckNums")
        check("and close", not seen("#ckNumsBox #resultText"))
        press("[data-ck-o='1']")
        check("Loop it", loop() == [6, 20, True] and js("S.pos") == 6 and "Looping Verse (0:06–0:20)" in status(), f"{loop()} {status()}")
        press("[data-ck-h='1']")
        check("Loop the hardest line", loop() == [12, 20, True] and "0:12–0:20" in status(), f"{loop()} {status()}")
        press("[data-ck-l='0']")
        check("Listen without a recording: says what is missing", "No recording of this phrase" in status(), status())
        js("S.loop.a = 12; S.loop.b = 14; S.loop.on = true; seek(12)")
        press("#play")
        wait(4600)
        press("#play")
        check("practising a loop keeps the report and counts", items()[0].startswith("1. Outro") and "Practice loops (on pitch): " in report(), report()[-200:])
        wait(500)
        js("S.ckTakes = S.takes.map(k => ({ ...k, song0: 39, song1: 60 }))")
        press("[data-ck-l='0']")
        wait(250)
        check("Listen plays your recording like the choir", js("!!S.review") and js(SOUNDING) == 2 and 40 <= js("S.review.song0") + 0.7 <= 41, str(js("S.review && S.review.song0")))
        press("#play")
        js("S.loop.a = S.loop.b = null; S.loop.on = false")
        press("#ckSave")
        bms = js("JSON.parse(localStorage.getItem('pc-bookmarks'))")
        lists = js("JSON.parse(localStorage.getItem('pc-prac-lists'))")
        check("Save as practice list", [(b["name"], b["a"], b["b"]) for b in bms] == [("Outro 0:40", 40, 60), ("Verse 0:06", 6, 20)] and lists[0]["name"].startswith("Check-up ") and [i["id"] for i in lists[0]["items"]] == [b["id"] for b in bms] and js("$('#ckSave').disabled"), str(bms))
        h = hist()["u-Morning"]
        check("remembered for next time", len(h) == 1 and h[0]["solid"] == 2 and h[0]["total"] == 4 and [x["t"] for x in h[0]["ph"]] == [1, 6, 20, 40], str(h))
        press("#ckClose")
        check("Close", not seen("#result") and status() == "Report closed.")
        press("#sheetOpen")
        tl = js("[...document.querySelectorAll('#sheetTable td.tap')].map(t => [...t.classList].find(c => c.startsWith('tl-')) || '')")
        check("the lyrics sheet shows the colours", tl[0] == "tl-good" and tl[5] == "tl-weak" and tl[1] == tl[2] != "tl-good", str(tl))
        press("#sheetClose")
        run([[1, 40, 0, 0], [40, 60, 80, 0]])
        check("compared with last time", "50% → now 75% ✓" in report() and "Better than last time: “Verse”" in report() and "Also weak last time." in report(), report())
        run([[1, 20, 0, 0], [20, 60, 0, 0.2]])
        check("late: says so", "ame in late (about 200 ms)" in report(), report())
        run([[1, 9.5, 0, 0], [20, 60, 0, 0]])
        check("lost the line", "you lost the line here" in report().lower() and "Verse" in items()[0], report())
        run([[20, 60, 0, 0]])
        check("sections you did not sing are left out", "2 sections not heard" in report() and "Every section was solid" in report(), report())
        run([[1, 1.4, 0, 0]])
        check("too little singing", "Too little singing to judge" in report() and seen("#result"), report())
        js("S.sheet = null; S.secCache = null")
        run([[1, 60, -70, 0]])
        check("without sections: groups of lines of 15 seconds or more", len(items()) == 3 and items()[0][3:].startswith("From ") and "From 0:01 0:01–0:20" in " ".join(items()) + " ".join(str(x) for x in [report()]), str(items()))
        js("S.lyrics = []; S.secCache = null")
        run([[1, 30, -70, 0]])
        check("without lyrics: stretches of the tune", "From 0:01" in " ".join(items()), str(items()))
        press("#ckClose")
        js("localStorage.removeItem('pc-checkups')")

        # ---------- a check-up from the dialog ----------
        open_song("Morning")
        js("$('#micOn').checked && $('#micOn').click()")
        press("#checkBtn")
        page.wait_for_selector("#ckSecs button")
        chosen = lambda: js("[...document.querySelectorAll('#ckSecs .ck-sec')].map(b => b.getAttribute('aria-pressed') === 'true')")
        check("the dialog offers the sections, all chosen", js("[...document.querySelectorAll('#ckSecs .ck-sec span:first-child')].map(s => s.textContent)") == list(SECTIONS) and all(chosen()) and page.inner_text("#ckSum").startswith("The whole song: 0:00–1:00"), page.inner_text("#ckSum"))
        page.click("#ckSecs .ck-sec >> nth=1")
        check("a tap chooses one", chosen() == [False, True, False, False] and page.inner_text("#ckSum").startswith("1 section: 0:06–0:20"), page.inner_text("#ckSum"))
        page.click("#ckSecs .ck-sec >> nth=3")
        check("another takes in what is between", chosen() == [False, True, True, True])
        page.click("#ckSecs .ck-sec >> nth=3")
        page.click("#ckSecs .ck-sec >> nth=2")
        check("a tap at its end makes it shorter", chosen() == [False, True, False, False], str(chosen()))
        js("singer(-70)")
        say("▶ Start")
        page.wait_for_function("S.playing", timeout=10000)
        check("it starts a moment before the section, with the microphone on and recording", 4.4 < js("songTime()") < 5.5 and js("!!S.mic && S.pending.length > 0") and seen("#checkBar") and "Check-up: Verse" in page.inner_text("#checkInfo"), f"{js('songTime()')} {page.inner_text('#checkInfo')}")
        wait(1500)
        press("#play")
        wait(200)
        press("#play")
        check("Pause and Play keep it going", js("S.playing && !!S.check"))
        page.wait_for_function("!S.check", timeout=20000)
        wait(900)
        check("it ends by itself with the report", "Verse" in items()[0] and "flat" in report() and not seen("#checkBar") and js("S.pos") >= 19.8, f"{items()} {js('S.pos')}")
        press("#ckClose")
        js("void checkupStart(0, 60, 'Whole song', true)")
        page.wait_for_function("S.playing")
        press("#checkCancel")
        check("Cancel", not js("S.check") and not js("S.playing") and not seen("#checkBar") and status() == "Check-up cancelled.")

        # ---------- a song without sections: whole song, your loop, your bookmarks or lyric lines (3.2.26) ----------
        js("""() => { S.sheet = null; S.secCache = null; S.loop.a = 10; S.loop.b = 20; S.loop.on = true;
            S.lyrics = [{ t: 1, text: 'First line' }, { t: 6, text: 'Second line' }, { t: 12, text: 'Third line' }, { t: 40, text: 'Last line' }];
            localStorage.setItem('pc-bookmarks', JSON.stringify([{ id: 'bx', uid: S.curUid || '', libId: S.cur.libId, a: 40, b: 55, name: 'Outro bit' }])); }""")
        press("#checkBtn")
        page.wait_for_selector("#ckWhat")
        opts = js("[...document.querySelectorAll('#ckWhat option')].map(o => o.textContent)")
        check("no sections: the list offers the whole song, the loop, the bookmark and lyric lines", opts == ["Whole song (1:00)", "Your loop · 0:10–0:20", "Outro bit · 0:40–0:55", "Lyric lines…"], str(opts))
        check("a loop that is set is chosen first", js("$('#ckWhat').value") == "loop" and page.inner_text("#ckSum") == "Your loop: 0:10–0:20." and not seen("#ckLines"), page.inner_text("#ckSum"))
        page.select_option("#ckWhat", "lines")
        check("Lyric lines… shows From and To", seen("#ckLines") and page.inner_text("#ckSum") == "“First line”: 0:01–0:06.", page.inner_text("#ckSum"))
        page.select_option("#ckTo", "2")
        check("from the first to the third line", page.inner_text("#ckSum") == "Lines 1–3: 0:01–0:40.", page.inner_text("#ckSum"))
        page.select_option("#ckFrom", "3")
        check("a From after the To takes the To along", js("$('#ckTo').value") == "3" and page.inner_text("#ckSum") == "“Last line”: 0:40–1:00.", page.inner_text("#ckSum"))
        page.select_option("#ckFrom", "1")
        page.select_option("#ckTo", "2")
        say("▶ Start")
        page.wait_for_function("S.playing && S.check")
        check("it sings the lines chosen", js("[S.check.a, S.check.b, S.check.label, S.check.full]") == [6, 40, "Lines 2–3", False], str(js("[S.check.a, S.check.b, S.check.label]")))
        press("#checkCancel")
        press("#checkBtn")
        page.wait_for_selector("#ckWhat")
        page.select_option("#ckWhat", "bm0")  # the loop was used up by the last check-up
        say("▶ Start")
        page.wait_for_function("S.playing && S.check")
        check("…or the bookmark", js("[S.check.a, S.check.b, S.check.label]") == [40, 55, "Outro bit"], str(js("[S.check.a, S.check.b, S.check.label]")))
        press("#checkCancel")
        js("localStorage.removeItem('pc-bookmarks')")

        # ---------- bugs found when the check-up moved to its own files (3.1.2) ----------
        js("localStorage.removeItem('pc-checkups')")
        run([[1, 60, -70, 0]])
        press("#ckNums")
        js("() => { try { checkReport(0, 60, true); } catch (e) { window.BROKE = String(e); } }")
        check("a new report while the numbers of the last one are open", not js("window.BROKE") and js("!!$('#resultText')"), str(js("window.BROKE")))
        js("() => { if (!$('#resultText')) location.reload(); }")
        ready(page)
        open_song("Morning")
        js("localStorage.removeItem('pc-checkups'); $('#ckClose') && $('#ckClose').click(); singer(0)")
        # late everywhere in an earlier run, then one section sung on time
        js("sung([[1, 60, 0, 0.3]])")
        js("void checkupStart(6, 12, 'Verse', false)")
        page.wait_for_function("S.playing")
        press("#checkCancel")
        check("a check-up of one section starts with a clean sheet", js("S.timStat.list.filter(x => x.off === 0.3).length") == 0, str(js("S.timStat.list.length")))
        js("() => { sung([[1, 60, 0, 0]]); const old = S.timStat.list.map(x => ({ ...x, off: 0.3 })); S.timStat.list.unshift(...old, ...old); S.fbLevel = 'strict'; checkReport(0, 60, false); S.fbLevel = 'normal'; }")
        check("a passage sung again is judged by the last time", "Every section was solid" in report(), report())
        js("$('#ckClose') && $('#ckClose').click(); localStorage.removeItem('pc-checkups')")
        # started twice
        js("void checkupStart(0, 60, 'Whole song', true)")
        page.wait_for_function("S.playing && S.check")
        js("void checkupStart(6, 20, 'Verse', false)")
        page.wait_for_function("S.playing && S.check && S.check.a === 6")
        press("#checkCancel")
        check("a second check-up started over the first: only one runs", not js("S.check") and not js("S.playing"))
        # another song
        js("void checkupStart(0, 60, 'Whole song', true)")
        page.wait_for_function("S.playing && S.check")
        open_song("Evening")
        check("another song ends the check-up", not js("S.check") and not seen("#checkBar"))
        js("S.check = null; $('#checkBar').hidden = true")
        open_song("Morning")
        js("void checkupStart(1, 30, 'Verse', false)")
        page.wait_for_function("S.playing && S.check")
        js("S.pts = []; sung([[1, 30, 0, 0]], 1, 30)")
        press("#checkFinish")
        js("(id) => openLibSong(id)", ids["Evening"])
        wait(900)
        check("the report of one song does not come up in the next", not seen("#anaBox") and "u-Evening" not in hist(), str(hist()))
        # a slow answer to the question for the microphone
        open_song("Morning")
        js("$('#micOn').checked && $('#micOn').click(); window.micWait = 7000")
        js("void checkupStart(0, 60, 'Whole song', true)")
        wait(6500)
        check("the microphone may take its time", "needs the microphone" not in status(), status())
        page.wait_for_function("S.playing && S.check", timeout=5000)
        press("#checkCancel")
        js("$('#micOn').checked && $('#micOn').click(); window.micWait = 1200")
        js("void checkupStart(0, 60, 'Whole song', true)")
        wait(100)
        open_song("Evening")
        wait(1600)
        check("not started in a song you opened meanwhile", not js("S.check") and not js("S.playing"))

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
