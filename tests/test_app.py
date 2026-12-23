"""Button sizes, dialogs, shortcuts and version numbers. Made-up data only.

Run from the repository folder:  python3 tests/test_app.py   (needs: pip install playwright)
"""
import functools
import re
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from helpers import screen, tab
from test_offline import ROOT, Site, check, failed, ready

# Everything visible that can be tapped, with a tap area under 44 px (an invisible ::after counts)
SMALL = """(scope) => [...(document.querySelector(scope)).querySelectorAll('button, .btn, select, summary, label.check, input[type=range]')]
  .filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
  .map(e => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after');
    const abs = a.position === 'absolute' && a.content !== 'none';
    return [e.id || e.className || e.textContent.trim().slice(0, 20),
      Math.round(Math.max(r.width, abs ? parseFloat(a.width) : 0)), Math.round(Math.max(r.height, abs ? parseFloat(a.height) : 0))]; })
  .filter(([, w, h]) => w < 44 || h < 44)"""


def main():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    version = re.search(r"const APP_VERSION='([^']+)'", html).group(1)
    check("the version is MAJOR.MINOR.PATCH", re.fullmatch(r"\d+\.\d+\.\d+", version), version)
    check("installed 2026-… versions (text comparison) see the update", version > "2026-12-17 a")
    check("the CHANGELOG has this version", f"## {version} " in (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"))
    check("no browser confirm() boxes", not re.search(r"[^\w.]confirm\(", html))

    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []

        # ---------- phone ----------
        for width in (340, 412):
            page = browser.new_context(**{**p.devices["Pixel 7"], "viewport": {"width": width, "height": 840}}).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(base)
            ready(page)
            # the three tabs, the editor open, and both screens with every fold-out open
            steps = (("Listen tab", lambda: None),
                     ("Practise tab", lambda: tab(page, "practise")),
                     ("Editor tab", lambda: tab(page, "editor")),
                     ("editor open", lambda: page.evaluate("document.querySelectorAll('#lyrPanel').forEach(d => d.open = true); $('#editBtn').click()")),
                     ("Songs screen", lambda: screen(page, "songs")),
                     ("Settings screen", lambda: (screen(page, "songs", False), screen(page, "settings"),
                                                  page.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"))))
            for name, go in steps:
                go()
                page.wait_for_timeout(300)
                small = page.evaluate(SMALL, "body")
                check(f"{width} px, {name}: tap areas at least 44 px", not small, str(small))
                over = page.evaluate("document.documentElement.scrollWidth - innerWidth")
                check(f"{width} px, {name}: no sideways scrolling", over <= 0, str(over))
            screen(page, "settings", False)
            page.evaluate("void pnoOpen()")
            page.wait_for_timeout(500)
            small = page.evaluate(SMALL, "#pnoView")
            check(f"{width} px, piano: tap areas at least 44 px", not small, str(small))

        # ---------- Back on the phone ----------
        page = browser.new_context(**p.devices["Pixel 7"]).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base)
        ready(page)
        hidden = lambda sel: page.locator(sel).is_hidden()

        def back():
            page.evaluate("history.back()")
            page.wait_for_timeout(350)

        page.locator("#tabEditor").tap()
        page.locator("#editBtn").tap()
        back()
        check("Back: ends editing, stays in the Editor tab", hidden("#editBar") and not hidden("#editBtn") and hidden("#backToast"))
        for name in ("songs", "settings"):
            page.locator(f"#{name}Btn").tap()
            check(f"{name} screen opens", not hidden(f"#{name}Screen"))
            back()
            check(f"Back: closes the {name} screen and stays in the app", hidden(f"#{name}Screen") and hidden("#backToast"))
        page.locator("#spdBtn").tap()
        back()
        check("Back: closes the speed slider", hidden("#spdPop") and hidden("#backToast"))
        back()
        check("Back: only then asks about leaving", not hidden("#backToast"))

        # ---------- laptop ----------
        page = browser.new_context(viewport={"width": 1366, "height": 768}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base)
        ready(page)
        check("laptop: buttons stay compact", page.locator("#play").bounding_box()["height"] < 44)

        is_open = lambda: not page.locator("#dlgView").is_hidden()
        page.keyboard.press("?")
        check("? opens the shortcut list", is_open() and "Keyboard shortcuts" in page.inner_text("#dlgView"))
        page.keyboard.press("Space")
        page.wait_for_timeout(300)
        check("Space presses the dialog's button and does not start the song", not is_open() and not page.evaluate("S.playing"))
        page.keyboard.press("?")
        page.keyboard.press("Escape")
        check("Esc closes the list", not is_open())
        page.keyboard.press("Space")
        page.wait_for_timeout(500)
        check("Space plays when no dialog is open", page.evaluate("S.playing"))
        page.keyboard.press("Space")
        tab(page, "editor")
        page.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
        page.locator("#lyrText").focus()
        page.keyboard.type("Why?")
        check("? can be typed in a text field", not is_open() and page.input_value("#lyrText").endswith("Why?"))

        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        section = readme.split("## Keyboard shortcuts")[1].split("\n## ")[0]
        rows = re.findall(r"\| `([^`]+)` \| (.+?) \|", section)
        check("the README lists the same shortcuts", [list(r) for r in rows] == page.evaluate("SHORTCUTS.flatMap(g => g[1])"))

        # ---------- questions ----------
        def answer(js, button):
            page.evaluate("window.result = 'waiting'; void " + js + ".then(r => { window.result = r; })")
            page.wait_for_selector("#dlgView:not([hidden])")
            text = page.inner_text("#dlgView")
            if button:
                page.locator("#dlgBtns").get_by_role("button", name=button).click()
            else:
                page.keyboard.press("Escape")
            page.wait_for_function("window.result !== 'waiting'")
            return text, page.evaluate("window.result")

        page.evaluate("Object.defineProperty(navigator, 'connection', { value: { type: 'cellular' }, configurable: true })")
        text, r = answer("okToDownload(60 * 1048576)", "Download now")
        check("big download: says the size, Download now goes on", r is True and "60 MB" in text, text)
        check("big download: Not now stops", answer("okToDownload(60 * 1048576)", "Not now")[1] is False)
        check("big download: Esc stops", answer("okToDownload(60 * 1048576)", None)[1] is False)
        check("small download: no question", page.evaluate("okToDownload(1048576)") is True)

        page.evaluate("""(async () => {
            const tune = { name: 'Tune <b>', contour: new Float32Array([60, 61]).buffer, lyrics: [], backs: [], created: 1 };
            await libPut({ ...tune, part: 'Tenor', mark: 'new' });
            await libPut({ ...tune, part: 'Alto 1', mark: 'old' });
        })()""")
        marks = "(async () => { const all = await libList(); const s = all.find(x => x.part === 'Alto 1'); return [all.length, s.mark]; })()"
        copy = "(async () => { const s = (await libList()).find(x => x.part === 'Tenor'); await copySongTo(s.id, 'Alto 1'); return 'done'; })()"
        text, _ = answer(copy, "Keep it")
        check("replace a song: Keep it changes nothing", page.evaluate(marks) == [2, "old"] and "Tune <b>" in text, text)
        answer(copy, "Replace song")
        check("replace a song: Replace song replaces it", page.evaluate(marks) == [2, "new"], str(page.evaluate(marks)))
        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
