"""Offline start, updates and the error banner. Made-up data only.

Run from the repository folder:  python3 tests/test_offline.py   (needs: pip install playwright)
A small local server plays GitHub Pages. It can be switched to "down", "error" or "slow".
"""
import functools
import io
import math
import re
import shutil
import struct
import tempfile
import threading
import time
import wave
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from helpers import screen

ROOT = Path(__file__).resolve().parent.parent
MODE = {"now": "ok"}
failed = []


def check(name, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + name + (f": {detail}" if detail and not ok else ""))
    if not ok:
        failed.append(name)


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "max-age=600")  # like GitHub Pages
        super().end_headers()

    def do_GET(self):
        if MODE["now"] == "error":
            self.send_error(503)
            return
        if MODE["now"] == "slow":
            time.sleep(9)
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass


def song():
    """Six seconds of a made-up tune."""
    sr, out = 22050, io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        for i in range(sr * 6):
            f = [196, 220, 247][i // (sr * 2)]
            w.writeframes(struct.pack("<h", int(9000 * math.sin(2 * math.pi * f * i / sr))))
    return out.getvalue()


def ready(page):
    page.wait_for_selector("#bootView", state="detached", timeout=40000)


# files the app no longer uses, kept on the site only because older service workers still name them (CLAUDE.md, rule 3)
RETIRED = {"js/ui/last-run.js"}  # 3.2.36: now run-numbers.js; delete once every phone runs 3.2.36


def static_checks():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    sw = (ROOT / "sw.js").read_text(encoding="utf-8")
    files = re.findall(r"'([^']+)'", re.search(r"APP_FILES = \[(.*?)\]", sw, re.S).group(1))
    missing = [f for f in files if f != "./" and not (ROOT / f).is_file()]
    check("every file in APP_FILES exists", not missing, str(missing))
    needed = set(re.findall(r"(?:src|href)=\"([\w./-]+\.(?:js|css|png|svg|webmanifest))\"", html))
    needed |= set(re.findall(r"'((?:lib|fonts|js)/[\w./-]+)'", html))
    needed |= {f.relative_to(ROOT).as_posix() for f in (ROOT / "js").rglob("*.js")}  # every module
    needed |= {"fonts/" + f for css in ("fonts.css",)
               for f in re.findall(r"url\(['\"]?([\w.-]+)", (ROOT / "fonts" / css).read_text())}
    needed -= {"lib/pdf.min.js", "lib/pdf.worker.min.js", "apple-touch-icon.png"}  # on first use / iPhone install only
    needed -= RETIRED
    check("APP_FILES has every file the page uses", needed <= set(files), str(needed - set(files)))


def main():
    static_checks()
    site = Path(tempfile.mkdtemp()) / "site"
    shutil.copytree(ROOT, site, ignore=shutil.ignore_patterns(".git", "voc_ft*", "tests"))
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(site)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(**p.devices["Pixel 7"])
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base)
        ready(page)
        page.evaluate("navigator.serviceWorker.ready")
        page.wait_for_function("navigator.serviceWorker.controller")
        page.set_input_files("#guideFile", {"name": "Test tune.wav", "mimeType": "audio/wav", "buffer": song()})
        page.wait_for_selector("#addLib:not([hidden])", state="attached", timeout=60000)
        page.evaluate("document.querySelector('#addLib').click()")
        page.wait_for_function("S.cur.libId != null", timeout=30000)
        page.evaluate("openLibSong(S.cur.libId)")  # opened from the library, so it is the song to reopen
        page.wait_for_function("localStorage.getItem('pc-last') != null", timeout=30000)
        page.wait_for_timeout(1500)
        check("no error banner in normal use", page.locator("#errBanner").count() == 0, page.evaluate("localStorage.getItem('pc-errlog')"))

        ctx.set_offline(True)
        page.reload()
        ready(page)
        check("offline: the app opens with the last song", "Test tune" in page.inner_text("body"))
        page.click("#play")
        page.wait_for_timeout(1500)
        check("offline: the song plays", page.evaluate("S.playing && songTime() > 0.3"))
        check("offline: fonts are there", page.evaluate("document.fonts.check('16px \"IBM Plex Sans\"')"))
        page.goto(base + "?tenor")
        ready(page)
        check("offline: a part link opens the app too", page.locator("#play").is_visible())
        check("offline: no error banner", page.locator("#errBanner").count() == 0, page.evaluate("localStorage.getItem('pc-errlog')"))
        ctx.set_offline(False)

        MODE["now"] = "error"
        page.goto(base)
        ready(page)
        check("site answers with an error: the saved copy opens", page.locator("#play").is_visible())
        MODE["now"] = "slow"
        t = time.time()
        page.goto(base, wait_until="commit")
        check("very weak signal: the saved copy opens after about 4 s", time.time() - t < 6, f"{time.time() - t:.1f} s")
        MODE["now"] = "ok"
        page.goto(base)
        ready(page)

        # an update while the app is open, then Reload
        idx = site / "index.html"
        idx.write_text(re.sub(r"APP_VERSION='[^']+'", "APP_VERSION='99.0.0'", idx.read_text(encoding="utf-8"), count=1), encoding="utf-8")
        page.evaluate("S.verCheckAt = 0; checkAppVersion()")
        page.wait_for_selector("#newVer:not([hidden])", timeout=8000)
        page.click("#newVerGo")
        page.wait_for_function("typeof APP_VERSION !== 'undefined' && APP_VERSION === '99.0.0'", timeout=20000)
        ready(page)
        check("an update arrives with Reload", True)
        check("the song is still there after the update", "Test tune" in page.inner_text("body"))
        check("no page errors", not errors, str(errors))

        # error banner
        page.evaluate("setTimeout(() => { throw new Error('test crash https://x.y/a?lib=secret'); })")
        page.wait_for_selector("#errBanner")
        log = page.evaluate("localStorage.getItem('pc-errlog')")
        check("a crash shows the banner and is noted", "test crash" in log)
        check("private link parts are not in the note", "secret" not in log, log)
        page.screenshot(path=str(Path(tempfile.gettempdir()) / "pc-banner.png"))
        page.get_by_role("button", name="Close", exact=True).last.click()
        screen(page, "settings")
        page.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)")
        page.wait_for_timeout(300)
        check("Settings shows the problem count", "1 problem" in page.inner_text("#errText"), page.inner_text("#errText"))
        page.locator("#errText").scroll_into_view_if_needed()
        page.screenshot(path=str(Path(tempfile.gettempdir()) / "pc-settings.png"))
        page.click("#errClear")
        check("Clear details empties the list", page.locator("#errRow").is_hidden())

        # the app itself fails to start
        idx.write_text(idx.read_text(encoding="utf-8").replace("const APP_VERSION=", "const const APP_VERSION="), encoding="utf-8")
        ctx2 = browser.new_context(**p.devices["Pixel 7"])
        broken = ctx2.new_page()
        broken.goto(base)
        check("a page that cannot start shows the banner", broken.locator("#errBanner").is_visible())
        idx.write_text((ROOT / "index.html").read_text(encoding="utf-8"), encoding="utf-8")
        (site / "js/lib/pitch.js").unlink()
        ctx3 = browser.new_context(**p.devices["Pixel 7"])
        broken = ctx3.new_page()
        broken.goto(base)
        broken.wait_for_timeout(500)
        check("a missing app file shows the banner", broken.locator("#errBanner").is_visible())
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
