"""Dark or light (3.12.0): follows the device, or the setting; kept, without a flash, on the graph too, and paper stays light.

Run from the repository folder:  python3 tests/test_theme.py   (needs: pip install playwright)
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from helpers import screen
from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready

DARK, LIGHT = "rgb(14, 20, 25)", "rgb(245, 247, 248)"


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []
        page = browser.new_context(viewport={"width": 384, "height": 780}, has_touch=True, is_mobile=True, color_scheme="light").new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        # the page's colour the moment it has a body: before the app itself has started
        page.add_init_script("""new MutationObserver((_, me) => { if (document.body) { me.disconnect(); window.first = getComputedStyle(document.body).backgroundColor; } })
            .observe(document, { childList: true, subtree: true })""")
        js = page.evaluate
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js(SONG, ["Morning", 0])
        js("libMeta().then(l => openLibSong(l[0].id))")
        page.wait_for_timeout(500)
        bg = lambda: js("getComputedStyle(document.body).backgroundColor")
        bar = lambda: js("[...new Set([...document.querySelectorAll('meta[name=theme-color]')].map((m) => m.content))]")
        # how bright the graph is: a drawing, so it must be painted again
        graph = lambda: js("""() => { const c = $('#lane'), d = c.getContext('2d').getImageData(c.width - 60, 0, 40, c.height).data;
            let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i]; return s / (d.length / 4); }""")

        check("without a choice: the same as the device", bg() == LIGHT and js("$('#themeSel').value") == "auto" and bar() == ["#f5f7f8"], str([bg(), bar()]))
        page.emulate_media(color_scheme="dark")
        page.wait_for_timeout(100)
        check("and it follows when the device changes", bg() == DARK and bar() == ["#0e1419"] and graph() < 60, str([bg(), bar(), graph()]))

        screen(page, "settings")
        page.locator("#themeSel").select_option("light")
        page.wait_for_timeout(100)
        check("Light: at once, on a dark device, also the graph and the status bar", bg() == LIGHT and bar() == ["#f5f7f8"] and graph() > 150, str([bg(), bar(), graph()]))
        check("pick lists and scroll bars too", js("getComputedStyle(document.documentElement).colorScheme") == "light")
        page.reload()
        ready(page)
        check("kept after a reload, from the first moment", js("window.first") == LIGHT and bg() == LIGHT and js("$('#themeSel').value") == "light", str([js("window.first"), bg()]))
        page.emulate_media(color_scheme="light")
        page.emulate_media(color_scheme="dark")
        page.wait_for_timeout(100)
        check("a change of the device does not undo the choice", bg() == LIGHT)

        screen(page, "settings")
        page.locator("#themeSel").select_option("dark")
        page.emulate_media(color_scheme="light")
        page.reload()
        ready(page)
        check("Dark on a light device, from the first moment", js("window.first") == DARK and bg() == DARK, str([js("window.first"), bg()]))
        page.emulate_media(media="print")
        check("paper stays light", js("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()") == "#f5f7f8")
        page.emulate_media(media="screen")

        screen(page, "settings")
        page.locator("#themeSel").select_option("auto")
        page.wait_for_timeout(100)
        check("Same as this device: back to the device, nothing stored", bg() == LIGHT and js("localStorage.getItem('pc-theme')") is None, bg())
        js("localStorage.setItem('pc-theme', 'purple')")
        page.reload()
        ready(page)
        check("a value it does not know counts as no choice", bg() == LIGHT and js("$('#themeSel').value") == "auto")
        check("no page errors", errors == [], "; ".join(errors[:3]))
        browser.close()
    srv.shutdown()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: " + "; ".join(failed))
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
