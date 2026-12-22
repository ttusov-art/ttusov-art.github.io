"""The lyrics sheet: reading a PDF table, the view, columns, melody shapes, following the song, loops, rebuilding, printing.

Run from the repository folder:  python3 tests/test_sheet.py   (needs: pip install playwright)
Made-up songs and a made-up PDF only (table_pdf writes it, so no extra library is needed).
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from helpers import actions, tab
from test_offline import ROOT, Site, check, failed, ready
from test_offline import song as song_file

COLS = (80, 200, 320, 440, 560)  # where the columns start; the last one is the right edge of the table
HEAD = ["SOPS", "A1", "TENORS", "BASS"]
# label, the four cells (a list: wrapped onto more lines), and "merged": the tenor cell also counts for the basses
ROWS = [
    ("Intro", ["Hum softly now", "Hum softly", "Over the quiet hill", "doo doo"], False),
    ("", ["Hum", "Hum", "the morning wakes", "doo"], False),
    ("Verse 1", ["Boats", "Boats", ["Small boats are", "drifting by the shore"], "dum dum"], False),
    ("Chorus", ["Sing", "Sing", "Sing with the river", ""], True),
    ("", ["Ah", "Ah", "Home we go", "Home"], False),
    ("Bridge", ["Solo", "", "(rest)", ""], False),
    ("Outro", ["Ooh", "Ooh", "Home again", "Home"], False),
]
MINE = ["Over the quiet hill", "the morning wakes", "Small boats are drifting by the shore", "Sing with the river", "Home we go", "Home again"]
TIMES = [1, 6, 10, 20, 30, 40]


def table_pdf(rows=ROWS, title="River Song", head=HEAD):
    """A one-page PDF with a drawn table, as a word processor would make it."""
    out, y = [], 60

    def text(x, top, s):
        s = s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        out.append(f"BT /F1 10 Tf 1 0 0 1 {x} {800 - top} Tm ({s}) Tj ET")

    def line(x0, y0, x1, y1):
        out.append(f"{x0} {800 - y0} m {x1} {800 - y1} l S")

    text(80, 30, title)
    for x, name in zip(COLS, head):
        text(x, y, name)
    for label, cells, merged in rows:
        top = y + 8
        lines = max(len(c) if isinstance(c, list) else 1 for c in cells)
        y = top + 12 + 12 * (lines - 1)
        line(14, top, COLS[-1], top)
        if label:
            text(20, top + 12, label)
        for k, cell in enumerate(cells):
            for i, s in enumerate(cell if isinstance(cell, list) else [cell]):
                if s:
                    text(COLS[k], top + 12 + 12 * i, s)
            if not (merged and k == 3):
                line(COLS[k] - 6, top, COLS[k] - 6, y + 8)
        line(COLS[-1], top, COLS[-1], y + 8)
    line(14, y + 8, COLS[-1], y + 8)
    body = "\n".join(out).encode()
    objs = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
            b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
            b"<</Length %d>>stream\n%s\nendstream" % (len(body), body), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    pdf, at = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        at.append(len(pdf))
        pdf += b"%d 0 obj%s\nendobj\n" % (i, o)
    xref = len(pdf)
    pdf += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % a for a in at)
    return pdf + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % xref


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 700}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("window.print = () => { window.PRINTED = (window.PRINTED || 0) + 1; }")
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("localStorage.setItem('pc-owner-parts', '[\"Tenor\"]'); S.part = 'Tenor'; S.toneSound = 'tone'")
        for k, name in enumerate(("Morning", "Evening")):
            js(SONG, [name, k])
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        status = lambda: page.inner_text("#status")
        stored = lambda name: js("(id) => libGet(id)", ids[name])
        cells = lambda sel="td.tap": js("(s) => [...document.querySelectorAll('#sheetTable ' + s)].map(x => x.textContent)", sel)
        heads = lambda: [t for t in cells("th:not(.off)") if t]   # the columns that show (a hidden one is a thin strip)
        now = lambda: cells("td.now")
        shapes = lambda: js("[...document.querySelectorAll('#sheetTable td.tap')].filter(x => x.querySelector('.shape')).map(x => x.childNodes[0].textContent)")
        loop = lambda: js("[S.loop.a, S.loop.b, S.loop.on]")
        is_open = lambda: js("!document.querySelector('#sheetView').hidden")

        press, _, open_song = actions(js, wait, ids, steady=False)

        def pick_pdf(pdf, sel="#lyrPdf"):
            page.set_input_files(sel, {"name": "sheet.pdf", "mimeType": "application/pdf", "buffer": pdf})

        def column(name):
            js("(n) => [...document.querySelectorAll('#sheetTable th.col-tap')].find(b => b.textContent === n).click()", name)   # the header is the switch (3.2.21)

        def row(text):
            return page.locator("#sheetTable td.tap", has_text=text).first

        def hold(text):
            row(text).scroll_into_view_if_needed()
            b = row(text).bounding_box()
            page.mouse.move(b["x"] + b["width"] - 15, b["y"] + b["height"] / 2)  # right of the frame's handles
            page.mouse.down()
            wait(650)
            page.mouse.up()
            wait(50)

        # ---------- reading the PDF ----------
        open_song("Morning")
        # ---------- lyrics typed by hand, no PDF ----------
        check("typed lyrics: the sheet can be opened", js("!$('#sheetOpen').disabled && !$('#sheetOpen3').hidden && $('#sheetFit').hidden"))
        js("() => { $('#lyrText').value = 'Softly now\\nthe river sings\\n(hum)\\nthe river sings\\nnot timed'; $('#lyrApply').click(); [2, 8, 14, 20, null].forEach((t, i) => { S.lyrics[i].t = t; }); lyrChanged(); }")
        # 3.2.20: the sheet button sits in the lyrics bar's top right corner, and a tap anywhere on the bar opens the sheet
        tab(page, "listen")
        wait(150)
        corner = js("(() => { const b = $('#sheetOpen3').getBoundingClientRect(), l = $('#lyrBar').getBoundingClientRect(); return $('#lyrBar').contains($('#sheetOpen3')) && b.top - l.top <= 4 && l.right - b.right <= 4; })()")
        check("the sheet button is in the lyrics bar's top right corner", corner)
        page.locator("#lyrNow").click()
        wait(100)
        check("Listen: a tap on the lyrics opens the sheet", is_open())
        press("#sheetClose")
        tab(page, "editor")
        page.locator("#lyrNow").click(force=True)
        wait(100)
        check("Editor: a tap on the lyrics does not open the sheet", not is_open())
        tab(page, "listen")
        press("#sheetOpen3")
        wait(100)
        check("one column, one row per line", heads() == ["Tenor"] and cells("tbody td") == ["Softly now", "the river sings", "(hum)", "the river sings", "not timed"], str(cells("tbody td")))
        check("named after the song, without a choice of parts", js("$('#sheetTitle').textContent") == "Morning" and js("!document.querySelector('#sheetTable th.col-tap')"))
        spans = js("[...document.querySelectorAll('#sheetTable td.tap')].map(x => [+x.dataset.a, +x.dataset.b])")
        check("timed lines know their time, also the same words twice and a note in brackets", spans == [[2, 8], [8, 14], [14, 20], [20, 23.25]], str(spans))
        js("seek(15)")
        check("it follows the song", now() == ["(hum)"], str(now()))
        hold("Softly now")
        check("holding a line loops it", loop() == [2, 8, True], str(loop()))
        hold("Softly now")
        row("Softly now").click()
        check("a tap goes to the line", js("S.pos") == 2, str(js("S.pos")))
        press("#sheetClose")
        js("() => { $('#lyrText').value = 'A new line\\n' + $('#lyrText').value; $('#lyrApply').click(); }")
        wait(700)
        press("#sheetOpen")
        wait(100)
        check("a line added above: still no shapes", shapes() == [], str(shapes()))
        check("nothing but the lines is saved", stored("Morning").get("sheet") is None and len(stored("Morning")["lyrics"]) == 6)
        js("S.lyrics.forEach(l => { l.t = null; }); lyrChanged()")
        press("#sheetOpen")
        check("without times the hint says what to do", "Time your lines first" in page.inner_text("#sheetHint") and cells() == [])
        press("#sheetClose")
        js("$('#lyrClear').click(); $('#lyrClear').click()")
        check("no lyrics: the buttons are away", js("$('#sheetOpen').disabled && $('#sheetOpen3').hidden"))
        js("openWarmup(false)")
        page.wait_for_function("S.cur.warmup")
        wait(300)
        check("the warm-up has no sheet", js("S.lyrics.length > 0 && $('#sheetOpen').disabled && $('#sheetOpen3').hidden"))
        open_song("Morning")

        pick_pdf(table_pdf())
        page.wait_for_function("S.sheet && S.lyrics.length === 6", timeout=15000)
        sheet = js("S.sheet")
        check("the title and the part names", sheet["title"] == "River Song" and sheet["cols"] == HEAD, str(sheet["cols"]))
        check("rows with their labels", [r["label"] for r in sheet["rows"]] == [r[0] or None for r in ROWS], str([r["label"] for r in sheet["rows"]]))
        check("a wrapped line is joined", sheet["rows"][2]["cells"][2] == MINE[2], str(sheet["rows"][2]))
        check("a merged cell counts for both parts", sheet["rows"][3]["cells"][3] == "Sing with the river" and sheet["rows"][3]["cont"] == [False, False, False, True], str(sheet["rows"][3]))
        check("my part's column is in use, without notes in brackets", js("S.lyrics.map(l => l.text)") == MINE, str(js("S.lyrics")))
        check("the column list", js("[...$('#lyrPdfCol').options].map(o => o.textContent)") == ["SOPS (7 lines)", "A1 (6 lines)", "TENORS (6 lines)", "BASS (6 lines)"], str(js("[...$('#lyrPdfCol').options].map(o => o.textContent)")))
        wait(700)
        check("sheet and lyrics are saved with the song", stored("Morning")["sheet"] == sheet and [x["text"] for x in stored("Morning")["lyrics"]] == MINE)
        page.select_option("#lyrPdfCol", label="BASS (6 lines)")
        check("another column can be picked", js("S.lyrics.map(l => l.text)") == ["doo doo", "doo", "dum dum", "Sing with the river", "Home", "Home"], str(js("S.lyrics.map(l => l.text)")))
        page.select_option("#lyrPdfCol", label="TENORS (6 lines)")
        pick_pdf(b"not a pdf")
        page.wait_for_function("$('#status').textContent.startsWith('Could not read the lyrics PDF')", timeout=15000)
        check("a broken file is refused, the sheet stays", js("S.sheet.rows.length") == 7, status())
        js("(t) => { S.lyrics.forEach((l, i) => { l.t = t[i]; }); lyrChanged(); }", TIMES)

        # ---------- the view ----------
        press("#sheetOpen")
        wait(100)
        check("it opens with title and columns", is_open() and js("$('#sheetTitle').textContent") == "River Song" and heads() == HEAD, str(heads()))
        check("my column is marked", js("[...document.querySelectorAll('#sheetTable th.col-tap')].map(b => b.getAttribute('aria-label'))") == ["Hide SOPS", "Hide A1", "Hide TENORS (your part)", "Hide BASS"] and cells("th.mine") == ["TENORS"])
        check("no part buttons and no fold button above the sheet (3.2.21)", js("!document.querySelector('#sheetParts') && !document.querySelector('#sheetMore')"))
        lab = js("(() => { const t = document.querySelector('#sheetTable td.lab .lab-txt'); return [getComputedStyle(t).writingMode, Math.round(document.querySelector('#sheetTable col.lab').getBoundingClientRect().width)]; })()")
        check("section names are turned sideways in a narrow column", lab[0] == "vertical-rl" and lab[1] <= 30, str(lab))
        check("only my timed lines can be tapped", cells() == MINE, str(cells()))
        spans = js("[...document.querySelectorAll('#sheetTable td.tap')].map(x => [+x.dataset.a, +(+x.dataset.b).toFixed(2)])")
        check("each line knows its time", spans == [[1, 6], [6, 10], [10, 20], [20, 30], [30, 40], [40, 42.25]], str(spans))
        check("a merged cell is one wide cell", js("[...document.querySelectorAll('#sheetTable td.tap')][3].colSpan") == 2)
        kinds = js("[...document.querySelectorAll('#sheetTable tbody tr')].map(r => r.className)")
        check("sections have their colours", kinds == ["sec st-intro", "st-intro", "sec st-verse", "sec st-chorus", "st-chorus", "sec st-bridge", "sec st-intro"], str(kinds))
        check("the page behind stays still", js("document.body.style.overflow") == "hidden")
        press("#sheetClose")
        check("Close", not is_open() and js("document.body.style.overflow") == "")
        press("#sheetOpen3")
        page.keyboard.press("Escape")
        check("the button on the graph opens it, Esc closes it", not is_open())
        js("S.lyrics = S.lyrics.flatMap(l => l.t === 10 ? [{ text: 'Small boats are', t: 10 }, { text: 'drifting by the shore', t: 14 }] : [l])")
        press("#sheetOpen")
        check("a long cell shows one line per timed lyric line", cells()[2:4] == ["Small boats are", "drifting by the shore"] and len(cells()) == 7, str(cells()))
        js("S.lyrics = S.lyrics.flatMap(l => l.t === 10 ? [{ text: 'Small boats are drifting by the shore', t: 10 }] : l.t === 14 ? [] : [l]); lyrChanged()")
        press("#sheetOpen")

        # ---------- columns and text size ----------
        column("A1")
        check("a column can be hidden", heads() == ["SOPS", "TENORS", "BASS"], str(heads()))
        strip = js("(() => { const th = document.querySelector('#sheetTable th.off'); return [th.textContent, th.getAttribute('aria-label'), Math.round(th.getBoundingClientRect().width), getComputedStyle(th.querySelector('.col-name')).writingMode]; })()")
        check("…it stays as a thin strip with its name sideways, which shows it again", strip[0] == "A1" and strip[1] == "Show A1" and strip[2] <= 30 and strip[3] == "vertical-rl", str(strip))
        press("#sheetOpen")
        check("and stays hidden", heads() == ["SOPS", "TENORS", "BASS"])
        column("SOPS")
        column("BASS")
        column("TENORS")
        check("the last column cannot be hidden", heads() == ["TENORS"], str(heads()))
        for name in ("A1", "SOPS", "BASS"):
            column(name)
        check("columns come back", heads() == HEAD, str(heads()))
        js("[...document.querySelectorAll('#sheetTable th.col-tap')][3].focus()")
        page.keyboard.press("Enter")
        check("Enter on a header hides its column, the focus stays on it", heads() == HEAD[:3] and js("document.activeElement.getAttribute('aria-label')") == "Show BASS", str(heads()))
        page.keyboard.press("Enter")
        check("Enter again shows it", heads() == HEAD, str(heads()))
        size = lambda: js("$('#sheetTable').style.getPropertyValue('--sheet-fs')")
        check("text size 15 px on the laptop", size() == "15px", size())
        press("#sheetBigger")
        press("#sheetBigger")
        press("#sheetSmaller")
        check("bigger and smaller", size() == "16px" and js("JSON.parse(localStorage.getItem('pc-sheettype')).fs") == 16, size())
        check("no font list and no Print in the sheet (3.2.20)", js("!document.querySelector('#sheetFont') && !$('#sheetView').contains($('#sheetPrint'))"))
        # storage full: the size still changes now, and the status line says it was not kept
        js("() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pc-sheettype') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; window.ROOM = () => { Storage.prototype.setItem = set; }; }")
        press("#sheetBigger")
        check("storage full: says the text size was not saved", "Couldn’t save the text size" in status() and js("JSON.parse(localStorage.getItem('pc-sheettype')).fs") == 16, status())
        js("ROOM()")

        # ---------- melody shapes ----------
        # a tap goes to the line and shows no shape; the button shows all or none (3.2.56)
        js("seek(30)")
        row("Over the quiet hill").click()
        wait(50)
        at = lambda text: js("(t) => +[...document.querySelectorAll('#sheetTable td.tap')].find(x => x.childNodes[0].textContent.startsWith(t)).dataset.a", text)
        check("a tap moves the playhead to the line, paused, without a shape", js("S.pos") == at("Over the quiet hill") and now() == [MINE[0]] and shapes() == [] and not js("S.playing"), f"{js('S.pos')} {now()} {shapes()}")
        row("Home we go").focus()
        page.keyboard.press("Enter")
        wait(50)
        check("Enter too", js("S.pos") == at("Home we go") and now() == [MINE[4]], f"{js('S.pos')} {now()}")
        press("#sheetPlay")
        page.wait_for_function("S.playing")
        row("Small boats").click()
        wait(300)
        check("while the song plays, it goes on from the line", js("S.playing") and 0 <= js("songTime()") - at("Small boats") < 1.5 and now() == [MINE[2]], f"{js('songTime()')} {now()}")
        press("#sheetPlay")
        js("localStorage.setItem('pc-shapes-' + S.cur.libId, '[1,2]')")
        press("#sheetOpen")
        wait(100)
        check("single shapes from an older version stay closed", shapes() == [], str(shapes()))
        press("#shapesAll")
        check("all shapes", shapes() == MINE and js("$('#shapesAllLbl').textContent") == "Hide all shapes")
        press("#sheetOpen")
        wait(100)
        check("shown shapes are remembered", shapes() == MINE and js("$('#shapesAllLbl').textContent") == "Hide all shapes", str(shapes()))
        press("#shapesAll")
        check("no shapes", shapes() == [] and js("$('#shapesAllLbl').textContent") == "Show all shapes")

        # ---------- following the song ----------
        js("seek(12)")
        check("the line at the playhead is marked", now() == [MINE[2]], str(now()))
        press("#shapesAll")
        js("seek(13)")
        dot = js("() => { const d = [...document.querySelectorAll('#sheetTable .shape-dot')].find(x => !x.hidden) || $('#sheetTable .shape-dot'); return [d.closest('td').childNodes[0].textContent.startsWith('Small boats') ? d.hidden : 'wrong line', parseFloat(d.style.left), parseFloat(d.style.top)]; }")
        check("a dot runs along the shape", dot[0] is False and dot[1] > 10, str(dot))
        press("#shapesAll")
        check("no previous and next phrase buttons (they looked like song skip, 3.2.20)", js("!document.querySelector('#sheetPrevPh') && !document.querySelector('#sheetNextPh')"))
        nav = js("[...document.querySelectorAll('#sheetNav button')].map(b => b.id)")
        check("the bottom row: Voice, Play, Bookmark", nav == ["sheetVoice", "sheetPlay", "sheetBm"], str(nav))
        press("#sheetPlay")
        wait(300)
        check("Play in the sheet", js("S.playing"))
        press("#sheetPlay")
        check("and Pause", not js("S.playing"))
        was = js("S.guideMuted === true")
        press("#sheetVoice")
        check("Voice is the same switch as on the main screen", js("S.guideMuted") is (not was) and js("$('#sheetVoice').getAttribute('aria-pressed') === $('#guideBtn').getAttribute('aria-pressed')"))
        press("#sheetVoice")

        # ---------- loops ----------
        hold("the morning wakes")
        check("holding a line loops it", loop() == [6, 10, True] and cells("td.inloop") == [MINE[1]], str(loop()))
        check("without showing its shape", shapes() == [], str(shapes()))
        check("a frame with its times", js("$('.sheet-loop span').textContent") == "↻ 0:06–0:10" and not js("$('.sheet-loop').hidden"))
        hold("Small boats")
        check("holding another line stretches the loop", loop() == [6, 20, True] and cells("td.inloop") == MINE[1:3], str(loop()))
        h = page.locator(".sl-h.bot").bounding_box()
        target = row("Home we go").bounding_box()
        page.mouse.move(h["x"] + 20, h["y"] + 8)
        page.mouse.down()
        page.mouse.move(h["x"] + 20, target["y"] + 10, steps=6)
        page.mouse.up()
        check("the frame's handle takes in more lines", loop() == [6, 40, True] and "Looping 0:06–0:40" in status(), f"{loop()} {status()}")
        h = page.locator(".sl-h.top").bounding_box()
        target = row("Sing with").bounding_box()
        page.mouse.move(h["x"] + 20, h["y"] + 8)
        page.mouse.down()
        page.mouse.move(h["x"] + 20, target["y"] + 10, steps=6)
        page.mouse.up()
        check("or fewer", loop() == [20, 40, True], str(loop()))
        hold("Sing with")
        check("holding a line inside the loop clears it", loop() == [None, None, False], str(loop()))
        hold("Home again")
        hold("Home again")
        check("holding inside the loop clears it", loop() == [None, None, False] and status() == "Loop cleared." and js("$('.sheet-loop').hidden"), status())
        # the bookmark button is the one of the main screen: the same menu, the number of bookmarks (3.2.50)
        js("S.loop.a = 6; S.loop.b = 10; S.loop.on = true; $('#loopOn').checked = true; seek(7)")
        page.click("#sheetBm")
        check("the sheet's Bookmarks opens the menu above it, in sight", js("(() => { const r = $('#secMenu').getBoundingClientRect(); return !$('#secMenu').hidden && r.top >= 0 && r.right <= innerWidth && r.bottom <= $('#sheetBm').getBoundingClientRect().top; })()") and js("$('#sheetBm').getAttribute('aria-expanded')") == "true")
        page.locator("#secMenu button", has_text="Bookmark this loop").click()
        page.wait_for_function("!$('#dlgView').hidden")
        js("$('#dlgBtns button.primary').click()")
        wait(100)
        bm = js("JSON.parse(localStorage.getItem('pc-bookmarks') || '[]')[0]")
        check("it saves the loop, and the button shows the number", bm and [bm["a"], bm["b"]] == [6, 10] and js("$('#sheetBm .bm-n').textContent") == "1" and js("$('#sheetBm').classList.contains('has-bm')"), str(bm))
        page.click("#sheetBm")
        row1 = js("(() => { const m = $('#secMenu').getBoundingClientRect(), r = $('#secMenu .pm-bm'), n = r.querySelector('.pm-name').getBoundingClientRect(), e = r.querySelector('.pm-bm-ed').getBoundingClientRect(); return [n.left >= m.left, n.width > 80, e.width < 60, e.right <= m.right]; })()")
        cut = js("[...document.querySelectorAll('#secMenu .pm-name')].filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.textContent)")
        check("its rows look as on the main screen: every name in sight, the pencil small at the right", all(row1) and not cut, f"{row1} {cut}")
        page.screenshot(path="/tmp/sheetbm.png")
        # on a phone it stays inside the screen (3.2.54: it was cut off at the left; only a laptop was tested)
        laptop = page.viewport_size
        for w in (340, 360, 412):
            page.set_viewport_size({"width": w, "height": 780})
            wait(200)
            box = js("(() => { const r = $('#secMenu').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom), Math.round($('#sheetNav').getBoundingClientRect().top)]; })()")
            check(f"{w} wide: the menu is inside the screen, above the buttons", box[0] >= 4 and box[1] <= w - 4 and box[2] >= 0 and box[3] <= box[4], str(box))
            if w == 360:
                page.screenshot(path="/tmp/sheetphone.png")
        page.set_viewport_size(laptop)
        wait(200)
        page.keyboard.press("Escape")
        check("Esc closes the menu, the sheet stays", js("$('#secMenu').hidden && !$('#sheetView').hidden"))
        js("S.loop.a = S.loop.b = null; S.loop.on = false")

        # ---------- sections and the last check-up ----------
        press("#sheetClose")
        tab(page, "listen")  # the lyrics editor above brought the Editor tab forward; the bookmark menu is in Listen
        press("#secBtn")
        page.locator("#secMenu >> text=Sections of the song").click()
        wait(50)
        menu = page.inner_text("#secMenu")
        check("the sheet's sections are in the Jump menu", all(s in menu for s in ("Intro", "Verse 1", "Chorus", "Outro")) and "Bridge" not in menu, menu)
        press("#secBtn")
        js("""localStorage.setItem('pc-checkups', JSON.stringify({ ['id' + S.cur.libId]: [{ a: 0, b: 60, ph: [{ t: 1, e: 6, s: 1 }, { t: 6, e: 10, s: 0.1 }] }], [S.curUid]: [{ a: 0, b: 60, ph: [{ t: 1, e: 6, s: 1 }, { t: 6, e: 10, s: 0.1 }] }] }))""")
        press("#sheetOpen")
        check("lines are coloured by the last check-up", cells("td.tl-good") == [MINE[0]] and cells("td.tl-weak") == [MINE[1]], f"{cells('td.tl-good')} {cells('td.tl-weak')}")

        # ---------- printing ----------
        press("#sheetPrint")
        js("[...document.querySelectorAll('#dlgBtns button')].find(b => b.textContent.startsWith('Lighter')).click()")
        page.wait_for_function("window.PRINTED === 1")
        check("the lighter print", js("document.body.classList.contains('print-light') && localStorage.getItem('pc-printlight') === '1'"))
        press("#sheetPrint")
        page.keyboard.press("Escape")
        wait(150)
        check("Esc cancels printing, the sheet stays open", js("window.PRINTED") == 1 and is_open() and js("$('#dlgView').hidden"))
        press("#sheetClose")
        # Print sits in the Lyrics editor since 3.2.20: with the sheet closed it draws it, prints, and closes it again
        press("#sheetPrint")
        js("[...document.querySelectorAll('#dlgBtns button')].find(b => b.textContent.startsWith('Lighter')).click()")
        page.wait_for_function("window.PRINTED === 2")
        check("Print from the Lyrics editor draws the sheet", is_open() and len(cells("tbody td")) > 0)
        js("window.dispatchEvent(new Event('afterprint'))")
        check("…and closes it after printing", not is_open())

        # ---------- rebuilding the sheet from the lines ----------
        js("""() => { const c = (t) => ['x', 'x', t, 'x']; S.sheet = { title: 'Chopped', cols: ['SOPS', 'A1', 'TENORS', 'BASS'], rows: [
              { label: 'Intro', cells: c('Over the') }, { label: null, cells: c('quiet hill') }, { label: null, cells: c('the morning') }, { label: null, cells: c('wakes') },
              { label: 'Verse', cells: c('Small boats are') }, { label: null, cells: c('drifting by') }, { label: null, cells: c('the shore') }, { label: null, cells: c('Sing with the river') }] };
              lyrChanged(); }""")
        wait(50)
        press("#sheetFit")
        rows = js("S.sheet.rows.map(r => [r.label, r.cells[2], r.cells[0]])")
        check("rebuilt: one row per line", rows == [["Intro", MINE[0], "x x"], [None, MINE[1], "x x"], ["Verse", MINE[2], "x x x"], [None, MINE[3], "x"]], str(rows))
        check("and said so", "8 rows from the PDF are now 4" in status(), status())
        wait(700)
        check("rebuilt rows are saved", len(stored("Morning")["sheet"]["rows"]) == 4 and len(stored("Morning")["sheet"]["rows0"]) == 8)
        check("and count as not published", "Morning" in js("JSON.stringify(unpubGet())"))
        press("#sheetFitUndo")
        wait(700)
        check("the PDF's own rows come back", js("S.sheet.rows.length") == 8 and js("S.sheet.rows0 === undefined") and len(stored("Morning")["sheet"]["rows"]) == 8)

        # ---------- another song ----------
        press("#sheetOpen")
        open_song("Evening")
        check("opening another song closes the sheet", not is_open() and js("S.sheet") is None)
        press("#sheetOpen")
        check("and that song shows its own lines", cells() == ["la la", "lu lu"], str(cells()))
        open_song("Morning")
        check("the sheet comes back with its song", js("S.sheet.rows.length") == 8)

        # ---------- bugs found when the sheet moved to its own files (3.0.20) ----------
        # a PDF that is ready only after you opened another song
        js("() => { const f = File.prototype.arrayBuffer; File.prototype.arrayBuffer = async function () { const b = await f.call(this); await new Promise((r) => setTimeout(r, 900)); window.READ = (window.READ || 0) + 1; return b; }; }")
        words = js("S.lyrics.map(l => l.text)")
        pick_pdf(table_pdf())
        wait(100)
        open_song("Evening")
        page.wait_for_function("window.READ === 1")
        wait(1200)
        check("a PDF that comes late does not land in another song", js("S.sheet") is None and stored("Evening").get("sheet") is None and js("S.lyrics.length") == 2, str(js("S.lyrics")))
        check("and the app says why", "another song" in status(), status())
        check("the first song keeps its lines", [x["text"] for x in stored("Morning")["lyrics"]] == words)
        open_song("Morning")
        pick_pdf(table_pdf())
        page.wait_for_function("window.READ === 2 && S.sheet.title === 'River Song'")
        wait(100)
        check("the sections follow the new PDF", "Bridge" not in js("JSON.stringify(S.secCache && S.secCache.list)"))
        js("(t) => { S.lyrics.forEach((l, i) => { l.t = t[i]; }); lyrChanged(); }", TIMES)
        # the same number of rows and the same lines, only another name for a section
        tab(page, "listen")  # importing a PDF brings the Editor tab forward; the Jump menu is in Listen
        page.locator("#secBtn").click()
        page.locator("#secMenu >> text=Sections of the song").click()
        page.locator("#secBtn").click()
        pick_pdf(table_pdf([("Refrain" if r[0] == "Chorus" else r[0], r[1], r[2]) for r in ROWS]))
        page.wait_for_function("window.READ === 3")
        wait(500)
        tab(page, "listen")  # importing a PDF brings the Editor tab forward; the Jump menu is in Listen
        page.locator("#secBtn").click()
        page.locator("#secMenu >> text=Sections of the song").click()
        wait(50)
        menu = page.inner_text("#secMenu")
        check("a section renamed in a new PDF gets its new name", "Refrain" in menu and "Chorus" not in menu, menu)
        page.locator("#secBtn").click()
        # another column, and back
        js("(t) => { S.lyrics.forEach((l, i) => { l.t = t[i]; }); lyrChanged(); }", TIMES)
        tab(page, "editor")  # the column choice is in the Lyrics editor
        page.select_option("#lyrPdfCol", label="BASS (6 lines)")
        js("$('#lyrTextUndo').click()")
        check("Undo after picking another column brings the timing back too", js("S.lyrics.map(l => [l.text, l.t])") == [list(x) for x in zip(MINE, TIMES)], str(js("S.lyrics")))
        open_song("Evening")
        check("the columns of one song's PDF are not offered in the next song", js("$('#lyrPdfRow').hidden") and not js("S.pdfCols"))
        open_song("Morning")
        # columns
        js("localStorage.removeItem('pc-sheethide-song'); localStorage.setItem('pc-sheethide', JSON.stringify(S.sheet.cols))")
        js("seek(12)")
        press("#sheetOpen")
        wait(100)
        check("every name hidden elsewhere: all columns show", heads() == HEAD)
        column("A1")
        check("then hiding one hides only that one", heads() == ["SOPS", "TENORS", "BASS"], str(heads()))
        check("the line at the playhead stays marked", now() == [MINE[2]], str(now()))
        column("A1")
        # text size at its limits
        js("localStorage.setItem('pc-sheettype', JSON.stringify({ fs: 30 }))")
        press("#sheetBigger")
        check("the text stops growing at 30 px", size() == "30px", size())
        js("localStorage.removeItem('pc-sheettype')")
        # shapes and a rebuilt sheet
        press("#sheetOpen")
        row("Home we go").click()
        wait(50)
        js("S.sheet.rows.unshift({ label: null, cells: ['a', 'b', 'Over the', 'd'] }); S.sheet.rows[1].cells[2] = 'quiet hill'")
        press("#sheetFit")
        wait(100)
        check("a rebuilt sheet shows no shape under another line", shapes() in ([], [MINE[4]]), str(shapes()))
        press("#sheetClose")

        # a song from a file has no sheet and no lyrics yet
        page.set_input_files("#guideFile", {"name": "other.wav", "mimeType": "audio/wav", "buffer": song_file()})
        page.wait_for_function("S.cur.fromFile && $('#status').textContent.startsWith('Ready')", timeout=30000)
        wait(100)
        check("a song from a file does not show the sheet or the lyrics of the song before", js("$('#sheetOpen').disabled && $('#sheetOpen3').hidden && $('#lyrPdfRow').hidden && $('#lyrText').value === '' && $('#lyrList').hidden"))
        open_song("Morning")

        # ---------- on a phone ----------
        page.set_viewport_size({"width": 360, "height": 740})
        press("#sheetOpen")
        wait(100)
        check("phone: nothing sticks out sideways", js("document.querySelector('.sheet-body').scrollWidth <= document.querySelector('.sheet-body').clientWidth"))

        press("#shapesAll")
        wait(50)
        out = js("[...document.querySelectorAll('#sheetTable .shape canvas')].filter(c => c.getBoundingClientRect().right > c.closest('td').getBoundingClientRect().right).length")
        check("phone: every melody shape stays in its own column", len(shapes()) > 0 and out == 0, f"{out} of {len(shapes())}")

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
