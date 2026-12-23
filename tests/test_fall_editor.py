"""The Editor on a phone held sideways (3.13.0): falling notes there too. Layout of every state at three sizes, fingers, turning the phone.
Made-up songs only.

Run from the repository folder:  python3 tests/test_fall_editor.py   (needs: pip install playwright)
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from helpers import tab
from test_beat import SONG
from test_fall import REACH
from test_offline import ROOT, Site, check, failed, ready
from test_touch import Hand

LINES = "libMeta().then((l) => libUpdate(l[0].id, { lyrics: Array.from({ length: 9 }, (_, i) => ({ t: 1 + 6 * i, text: i % 2 ? 'and let it go over the hills' : 'hold the line' })) }))"
# buttons on the screen that lie on each other, and note tools the orange line runs through
CLASH = """() => { const vis = [...document.querySelectorAll('button, label.mic-btn, .ed-chip, .ed-hint, .rep-offer > span')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden');
    const R = vis.map((b) => b.getBoundingClientRect()), name = (i) => vis[i].id || vis[i].className || vis[i].textContent, out = [];
    R.forEach((a, i) => R.forEach((b, k) => { if (i < k && !vis[i].contains(vis[k]) && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(name(i) + ' / ' + name(k)); }));
    const g = $('#lane').getBoundingClientRect(), keys = parseFloat(document.body.style.getPropertyValue('--keys-h')), y = g.bottom - keys - 2;
    R.forEach((a, i) => { if (vis[i].closest('#edOver') && a.top < y && a.bottom > y) out.push(name(i) + ' / orange line'); });
    return out; }"""
# the graph has taken the room it now has (it follows one frame later)
FITTED = "Math.abs($('#lane').getBoundingClientRect().bottom - $('.lane-wrap').getBoundingClientRect().bottom) < 2"
SHOWN = "() => [...document.querySelectorAll('#edOver button')].filter((b) => b.getClientRects().length).map((b) => b.id).sort()"
ALWAYS, WITH = ["edRedo", "edShL", "edShR", "edSplit", "edUndo"], ["edClearSel", "edDel", "edDown", "edFill", "edOctDown", "edOctUp", "edUp"]
REVIEW = """async () => { const [{ lineDiff, lyricDiff }, { startReview }] = await Promise.all([import('./js/lib/diff.js'), import('./js/ui/review.js')]);
    const s = await libGet((await libMeta())[0].id), a = new Float32Array(s.contour), b = Float32Array.from(a), l = s.lyrics.map((x) => ({ ...x }));
    for (let i = 1100; i < 1200; i++) b[i] += 2;
    l[2] = { ...l[2], text: 'hold the long line' };
    startReview({ received: Date.now(), notes: lineDiff(a, b, Float32Array.from(a, (_, i) => i * s.hop)), lyrics: lyricDiff(s.lyrics, l) }, s.id); }"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []

        def open_app(w, h):
            page = browser.new_context(viewport={"width": w, "height": h}, has_touch=True, is_mobile=True).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://localhost:{srv.server_port}/")
            ready(page)
            page.evaluate(SONG, ["Morning", 0])
            page.evaluate(LINES)
            page.evaluate("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]'); libMeta().then(l => openLibSong(l[0].id))")
            page.wait_for_function("S.beat && S.mkey", timeout=40000)
            page.evaluate("S.beat = { bpm: 120, offset: 0, bpb: 4, auto: false }; S.pdelay = 0; seek(10)")
            page.wait_for_function("!document.querySelector('#bootView')")
            tab(page, "editor")
            page.wait_for_timeout(300)
            return page

        def edit(page, on=True):
            page.evaluate("S.edSnap = null")  # no question about keeping the edits
            page.locator("#editBtn").tap()
            page.wait_for_function("(on) => !!S.editMode === on", arg=on)
            page.wait_for_timeout(250)

        # ---------- every state fits, at three sizes ----------
        for w, h in ((640, 280), (725, 336), (915, 412)):
            page = open_app(w, h)
            js = page.evaluate

            def fits(what, more=True, extra=""):
                page.wait_for_timeout(250)
                lost, clash = js(REACH), js(CLASH)
                wide = js("document.documentElement.scrollWidth")
                check(f"{w} × {h}, {what}", lost == [] and clash == [] and wide <= w and bool(more), f"lost {lost} clash {clash} {extra}")

            js("$('#reportBtn').hidden = false; document.querySelectorAll('.member-tip').forEach((t) => (t.hidden = false))")  # a member has these too, upright
            place = lambda *ids: js("(ids) => ids.map((q) => { const r = $(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })", list(ids))
            tab(page, "listen")
            page.wait_for_timeout(250)
            six, high = place("#prevSong", "#play", "#nextSong", "#restart", "#songLoop", "#secBtn"), js("$('#lane').clientHeight")
            tab(page, "editor")
            page.wait_for_timeout(250)
            mine, before = place("#prevSong", "#play", "#nextSong", "#restart", "#editBtn", "#edTimeBtn"), js("$('#lane').clientHeight")
            fits("Editor: falling notes, its two tools where Listen has Repeat song and Bookmarks, the graph as high as there (3.14.0)",
                 js("document.body.classList.contains('fall')") and mine == six and before == high, str([mine, six, before, high]))
            edit(page)
            fits("editing: only the tools that work without a selection, and what to do", js(SHOWN) == ALWAYS and page.locator(".ed-hint").is_visible() and js("$('#lane').clientHeight") > before, str(js(SHOWN)))
            page.screenshot(path=f"/tmp/pc-fall-edit-{w}.png")
            COL = "['edShR', 'edShL', 'edSplit'].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.right, r.top]; })"
            col = js(COL)
            check(f"{w} × {h}, editing: ▲ Line, ▼ Line and Cut in one column", len({(a, b) for a, b, _ in col}) == 1 and [c[2] for c in col] == sorted(c[2] for c in col), str(col))
            js("S.sel = { a: 11, b: 12.5, m: 53 }; updateSelInfo(); draw()")
            at = js("Object.fromEntries([...document.querySelectorAll('#edOver button')].map((b) => { const r = b.getBoundingClientRect(); return [b.id, [(r.left + r.right) / 2, (r.top + r.bottom) / 2, r.width]]; }))")
            low_high = [at[k][0] for k in ("edOctDown", "edDown", "edUp", "edOctUp")]
            fits("a selection: all tools, lower notes left, later above earlier", js(SHOWN) == sorted(ALWAYS + WITH) and low_high == sorted(low_high) and at["edShR"][1] < at["edShL"][1] and page.locator(".ed-hint").is_hidden()
                 and all(v[2] >= 44 for v in at.values()) and "–" in js("$('#edChip').textContent"), str(at))
            check(f"{w} × {h}, a selection: they stay where they were, Fill, Remove and ✕ beside them", js(COL) == col and all(at[k][0] > at["edSplit"][0] + 50 for k in ("edFill", "edDel", "edClearSel")), str([col, js(COL)]))
            if h > 310:
                col = sorted(at[k][1] for k in ("edUndo", "edShR", "edShL", "edSplit"))
                check(f"{w} × {h}, a selection: the tools are 44 px apart for a finger", all(b - a >= 43.5 for a, b in zip(col, col[1:])), str(col))
            view, still = js("[S.view.lo, S.view.hi]"), js("$('#edUp').getBoundingClientRect().top")
            page.locator("#edUp").tap()
            page.wait_for_selector("#repOffer:not([hidden])")
            page.wait_for_function(FITTED)
            fits("the question about repeats stands above the tools, no button moves, the keys stay free", js("$('#edUp').getBoundingClientRect().top") == still and js("$('#repOffer').getBoundingClientRect().bottom < $('#lane').getBoundingClientRect().bottom - 60") and page.evaluate("$('#repOffer').scrollWidth <= $('#repOffer').clientWidth"))
            check(f"{w} × {h}: an edit does not move the rows", js("[S.view.lo, S.view.hi]") == view, str([view, js("[S.view.lo, S.view.hi]")]))
            page.screenshot(path=f"/tmp/pc-fall-repeats-{w}.png")
            page.locator("#repOffer [data-no]").tap()
            js("import('./js/ui/messages.js').then((m) => m.setStatus('Put the playhead inside a held note (where the line continues) to start a new note there.', true))")
            page.wait_for_function(FITTED)
            st = js("[$('#status').getBoundingClientRect().toJSON(), $('#lane').getBoundingClientRect().bottom]")
            check(f"{w} × {h}, editing: a warning can be read under the keys", st[0]["top"] >= st[1] - 1 and st[0]["height"] > 15 and st[0]["bottom"] <= h, str(st))
            js("import('./js/ui/messages.js').then((m) => m.setStatus('Fine.'))")
            js("$('#edUndo').click(); $('#edClearSel').click()")
            edit(page, False)
            page.locator("#edTimeBtn").tap()
            page.wait_for_function("!!S.tap")
            page.wait_for_function(FITTED)
            words = js("[$('#lyrNow').scrollWidth, $('#lyrNow').clientWidth]")
            fits("timing the lyrics: the line to place can be read, its buttons under the keys", words[0] <= words[1] + 1 and js("$('#lyrPlace').getBoundingClientRect().top >= $('#lane').getBoundingClientRect().bottom"), str(words))
            page.screenshot(path=f"/tmp/pc-fall-time-{w}.png")
            js("$('#editBtn').click()")
            page.wait_for_timeout(250)
            fits("notes while timing: the timing waits", js("!!S.tap && S.editMode") and page.locator("#lyrPlace").is_hidden() and page.locator("#editBtn").is_visible())
            js("S.edSnap = null; $('#editBtn').click()")
            page.wait_for_timeout(200)
            check(f"{w} × {h}: and goes on after Done editing", js("!!S.tap && !S.editMode") and page.locator("#lyrPlace").is_visible())
            js("$('#edTimeBtn').click()")
            page.wait_for_function("!S.tap")
            js(f"({REVIEW})()")
            page.wait_for_selector("#sugBar:not([hidden])")
            js("S.sel = { a: 11, b: 12, m: 53 }; updateSelInfo(); draw()")
            page.wait_for_timeout(300)
            page.screenshot(path=f"/tmp/pc-fall-review-{w}.png")
            bar = js("[$('#sugBar').scrollHeight, $('#sugBar').clientHeight]")
            if bar[0] > bar[1] + 1:  # a very low screen: the bar scrolls
                check(f"{w} × {h}, a review: only a very low screen scrolls its bar; Accept is in sight", h <= 310 and js("$('#sgAcc').getBoundingClientRect().bottom <= $('#sugBar').getBoundingClientRect().bottom") and js(CLASH) == [], str([bar, js(CLASH)]))
            else:
                fits("a review: its bar under the keys, the note tools above")
            page.context.close()

        # ---------- fingers ----------
        page = open_app(725, 336)
        js, hand = page.evaluate, Hand(page)
        lane = lambda: page.locator("#lane").bounding_box()
        keys = lambda: js("parseFloat(document.body.style.getPropertyValue('--keys-h'))")
        room = lambda: lane()["height"] - keys()
        pps = lambda: room() / js("S.win")
        line = lambda: lane()["y"] + room()                          # the playhead: the top of the keys
        y = lambda t: line() - (t - js("S.pos")) * pps()
        rh = lambda: (lane()["width"] - 8) / js("S.view.hi - S.view.lo + 1")
        x = lambda m: lane()["x"] + 4 + (m - js("S.view.lo") + 0.5) * rh()
        near = lambda a, b, tol=0.03: a is not None and abs(a - b) <= tol
        sel = lambda: js("S.sel && [Math.min(S.sel.a, S.sel.b), Math.max(S.sel.a, S.sel.b)]")
        note = lambda t: js("(t) => Math.round(S.tM[Math.round(t / 0.01)] * 100) / 100", t)

        def hold(px, py, to=None):
            hand.down(px, py)
            page.wait_for_timeout(700)
            if to is not None:
                hand.move(px, to, steps=8)
            hand.up()

        # is a colour near (px, py) on the graph? teal or orange, by which channel leads
        teal = """([px, py]) => { const c = $('#lane'), r = c.getBoundingClientRect(), k = c.width / r.width, d = c.getContext('2d').getImageData(Math.round((px - r.left) * k), Math.round((py - r.top) * k), 1, 1).data; return d[1] > d[0] + 25; }"""
        orange = """([px, py]) => { const c = $('#lane'), r = c.getBoundingClientRect(), k = c.width / r.width; for (let dy = -2; dy <= 2; dy++) { const d = c.getContext('2d').getImageData(Math.round((px - r.left) * k), Math.round((py + dy - r.top) * k), 1, 1).data; if (d[0] > d[2] + 60) return true; } return false; }"""
        free = x(js("S.view.hi") - 2)
        check("the orange line stands on the keys, as in Listen (3.14.0)", js(orange, [free, line() - 1]) and not js(orange, [free, line() - 47]))

        # ---------- a key changes the whole note on the orange line (3.14.0) ----------
        run = lambda a, b: js("([a, b]) => [...new Set([...S.tM.slice(a * 100, b * 100)].map((m) => Math.round(m * 100) / 100))]", [a, b])
        steps = lambda: js("S.undo.length")

        def play_key(m):
            b = lane()
            hand.down(x(m), b["y"] + room() + 8)  # at the back, where every key is as wide as its row
            page.wait_for_timeout(60)
            hand.up()
            page.wait_for_timeout(60)

        js("S.lyrShow = true; seek(10.2)")
        here, before, after = run(10, 10.5), run(9.5, 10), run(10.5, 11)
        check("the song: three notes in a row", [len(q) for q in (here, before, after)] == [1, 1, 1] and here not in (before, after), str([before, here, after]))
        play_key(here[0] + 3)
        check("without editing a key only sounds", run(10, 10.5) == here and steps() == 0)
        edit(page)
        play_key(here[0] + 3)
        check("the whole note is the key's now, also what has gone behind the keys", run(10, 10.5) == [here[0] + 3] and run(9.5, 10) == before and run(10.5, 11) == after and steps() == 1, str([run(9.5, 10), run(10, 10.5), run(10.5, 11)]))
        check("it stands above that key", js(teal, [x(here[0] + 3), y(10.35)]))
        play_key(after[0])
        play_key(here[0] + 1)
        check("another key right after changes the same note, also when it was as high as its neighbour", run(10, 10.5) == [here[0] + 1] and run(10.5, 11) == after, str([run(10, 10.5), run(10.5, 11)]))
        page.locator("#edUndo").tap()
        check("one Undo brings the old note back", run(10, 10.5) == here and steps() == 0, str([run(10, 10.5), steps()]))
        js("seek(10.2)")
        words = js("Math.max(...S.lyrHits.filter((h) => h.x1 < parseFloat(document.body.style.getPropertyValue('--keys-h')) + 40).map((h) => h.y1))")
        under = js("S.view.hi") - 3
        check("the words of the line you are in stand above the highest keys", lane()["x"] + lane()["width"] - x(under) < words, str(words))
        play_key(under)
        check("a key under those words works too", run(10, 10.5) == [under] and not js("S.lyrDrag"), str([under, run(10, 10.5)]))
        page.locator("#edUndo").tap()
        play_key(here[0])
        check("its own key changes nothing", run(10, 10.5) == here and steps() == 0)
        b = lane()
        hand.down(x(here[0]), b["y"] + room() + 8)
        hand.move(x(here[0] + 4), b["y"] + room() + 8, steps=8)
        hand.up()
        check("sliding over the keys: the one you let go of counts", run(10, 10.5) == [here[0] + 4] and steps() == 1, str(run(10, 10.5)))
        page.locator("#edUndo").tap()
        js("(() => { for (let i = 1000; i < 1050; i++) S.tM[i] = NaN; draw(); })()")
        play_key(here[0] + 3)
        check("in a rest a key only sounds", js("isNaN(S.tM[1020])") and steps() == 0)
        js("(m) => { for (let i = 1000; i < 1050; i++) S.tM[i] = m; draw(); }", here[0])
        js("play()")
        page.wait_for_function("S.playing")
        was_line = js("S.tM.slice(900, 1400).join()")
        play_key(here[0] + 3)
        js("stop()")
        check("while the song plays a key only sounds", js("S.tM.slice(900, 1400).join()") == was_line and steps() == 0)
        js("$('#repOffer').hidden = true; seek(10); S.edSnap = null")
        edit(page, False)

        edit(page)
        hold(x(57), y(11.2))
        check("hold selects the beat under the finger", near(sel()[0], 11) and near(sel()[1], 11.25, 0.26), str(sel()))
        js("S.sel = null; updateSelInfo(); draw()")
        hold(x(57), y(11.2), to=y(12.2))
        a = sel()
        check("hold and drag up selects on to later beats", near(a[0], 11) and 12.2 <= a[1] <= 12.6, str(a))
        mid = lane()["x"] + lane()["width"] / 2
        hand.down(mid, y(a[1]))
        hand.move(mid, y(13))
        hand.up()
        check("the upper handle makes it longer", near(sel()[1], 13), str(sel()))
        hand.down(x(57), y(11.6))
        page.wait_for_timeout(700)
        hand.up()
        check("hold inside clears it", sel() is None, str(sel()))

        js("S.sel = { a: 11, b: 11.5, m: 53 }; updateSelInfo(); draw()")
        was = note(11.2)
        page.locator("#edUp").tap()
        check("½ to the right is a semitone higher, and the note stands further right", note(11.2) == was + 1 and js(teal, [x(was + 1), y(11.25)]), str([was, note(11.2)]))
        page.locator("#edOctDown").tap()
        check("Oct to the left is an octave lower", note(11.2) == was - 11, str(note(11.2)))
        page.locator("#edUndo").tap()
        page.locator("#edUndo").tap()
        check("Undo twice brings the note back", note(11.2) == was, str(note(11.2)))
        b = lane()
        hand.down(x(52), b["y"] + b["height"] - 8)
        hand.up()
        check("a key fills the selection with its note", note(11.2) == 52, str(note(11.2)))
        page.locator("#edUndo").tap()
        js("$('#edClearSel').click()")
        ends = lambda: js("(() => { let i = 1120; while (i < 1300 && S.tM[i] === S.tM[1120]) i++; return i / 100; })()")
        first = ends()
        page.locator("#edShR").tap()
        check("▲ Line moves the line later", near(ends() - first, 0.125, 0.02), str([first, ends()]))
        page.locator("#edShL").tap()
        check("▼ Line moves it back", near(ends(), first, 0.02), str([first, ends()]))
        js("$('#repOffer').hidden = true")
        page.wait_for_timeout(200)

        # lyric labels at the right edge: each just above its line; drag up = later
        right = lane()["x"] + lane()["width"]
        t2 = js("S.lyrics[2].t")
        js("seek(12)")
        hits = js("S.lyrHits.map((h) => [h.i, h.x1 > h.x, h.y1 > 40])")
        check("a line's words stand at its time", [2, True, True] in hits, str(hits))
        hand.down(right - 30, y(t2) - 8)
        hand.move(right - 30, y(t2 + 1) - 8)
        hand.up()
        check("dragging the words up moves the line later", near(js("S.lyrics[2].t"), t2 + 1, 0.13), str(js("S.lyrics[2].t")))
        page.locator("#edUndo").tap()
        check("Undo takes it back", near(js("S.lyrics[2].t"), t2), str(js("S.lyrics[2].t")))
        js("$('#repOffer').hidden = true")
        page.wait_for_timeout(200)
        pos = js("S.pos")
        hand.down(x(57), y(t2) - 8)
        hand.move(x(57), y(t2) - 8 + pps() / 2)
        page.wait_for_timeout(150)
        hand.up()
        check("the same height far from the words moves the song, not the line", near(js("S.lyrics[2].t"), t2) and near(js("S.pos"), pos + 0.5, 0.1), str([js("S.lyrics[2].t"), pos, js("S.pos")]))

        # ---------- turning the phone while editing ----------
        js("seek(10); S.sel = { a: 10.5, b: 11.5, m: 53 }; updateSelInfo(); draw()")
        page.set_viewport_size({"width": 384, "height": 725})
        page.wait_for_function("!document.body.classList.contains('fall')")
        page.wait_for_timeout(300)
        up = js("[S.editMode, S.sel.a, S.win, $('#edUp').getBoundingClientRect().left > $('#edFill').getBoundingClientRect().right, getComputedStyle($('#edUp .ed-ar')).transform, getComputedStyle($('.ed-hint')).display]")
        check("upright: the editor and the selection stay, the tools stand as before, arrows up and down", up[:2] == [True, 10.5] and up[2:] == [8, True, "none", "none"], str(up))
        lost = [b for b in js(REACH) if b in ALWAYS + WITH]
        check("upright: the note tools whole and in reach", lost == [], str(lost))
        page.set_viewport_size({"width": 725, "height": 336})
        page.wait_for_function("document.body.classList.contains('fall')")
        page.wait_for_timeout(300)
        check("sideways again: still there", js("[S.editMode, S.sel.a]") == [True, 10.5] and js(REACH) == [], str(js(REACH)))
        js("$('#edClearSel').click()")
        edit(page, False)
        check("Done editing: the note tools are put away", js("[$('#editBtn .ed-name').textContent, $('.ed-grps').parentElement.id, $('#edOver').hidden]") == ["Edit target line", "editBar", True])

        # ---------- timing ----------
        js("seek(10)")
        page.locator("#edTimeBtn").tap()
        page.wait_for_function("!!S.tap")
        js("S.tap.i = 2; seek(12.5)")
        page.wait_for_timeout(100)
        page.locator("#lyrPlace").tap()
        placed = js("S.lyrics.map((l) => l.t)")
        check("Place here puts a line at the playhead", 12.5 in [round(t, 2) for t in placed if t is not None], str(placed))
        page.locator("#lyrUndo").tap()
        page.locator("#edTimeBtn").tap()
        page.wait_for_function("!S.tap")
        check("no page errors", errors == [], "; ".join(errors[:3]))
        browser.close()
    srv.shutdown()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: " + "; ".join(failed))
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
