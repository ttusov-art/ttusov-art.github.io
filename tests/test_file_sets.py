"""One set of files per version (3.1.13): a start never mixes old and new app files.

A small local server plays GitHub Pages and can "upload" new versions: it changes APP_VERSION in the page and adds a
marker to js/state.js (A, B, C), so the test can see which version of that file the page really runs. It can also play
GitHub's old copies (an address without ?v= still gets the old file) and a weak signal for one file. Made-up data only.

Run from the repository folder:  python3 tests/test_file_sets.py   (needs: pip install playwright)
"""
import functools
import re
import shutil
import subprocess
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
failed = []
NOW = {"build": "A", "before": None, "stale": False, "slow": None, "old_sw": False}
VERSIONS = {"A": "90.0.1", "B": "90.0.2", "C": "90.0.3"}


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

    def send_text(self, text, kind):
        body = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = urlsplit(self.path)
        path, versioned = parts.path, "v=" in parts.query
        # GitHub's old copy: an address it has seen before still gets the file of the version before
        build = NOW["before"] if NOW["stale"] and not versioned and NOW["before"] else NOW["build"]
        try:
            if path in ("/", "/index.html"):
                html = (ROOT / "index.html").read_text(encoding="utf-8")
                return self.send_text(re.sub(r"const APP_VERSION='[^']+'", f"const APP_VERSION='{VERSIONS[build]}'", html, count=1), "text/html")
            if path == "/js/state.js":
                if NOW["slow"] == path:
                    time.sleep(9)
                return self.send_text((ROOT / "js/state.js").read_text(encoding="utf-8") + f"\nglobalThis.pcTestBuild = '{build}';\n", "text/javascript")
            if path == "/sw.js":
                sw = OLD_SW if NOW["old_sw"] else (ROOT / "sw.js").read_text(encoding="utf-8")
                return self.send_text(sw.replace("fill(v, 20000)", "fill(v, 300)"), "text/javascript")   # the test need not wait 20 s
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass


OLD_SW = subprocess.run(["git", "show", "934c6c4:sw.js"], cwd=ROOT, capture_output=True, text=True).stdout   # 3.1.12


def ready(page):
    page.wait_for_selector("#bootView", state="detached", timeout=40000)


def running(page):
    """the version of the page and of the js/state.js it really ran (a marker the file sets when it runs;
    import() from a test is no proof: it can load the file again by its own way)"""
    return page.evaluate("APP_VERSION + ' ' + globalThis.pcTestBuild")


def complete(page, build, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate(f"(async k => await caches.has(k) && !!(await (await caches.open(k)).match('/__complete')))('pc-app-set-{VERSIONS[build]}')"):
            return True
        time.sleep(0.3)
    return False


def upload(build):
    NOW["before"], NOW["build"] = NOW["build"], build


def main():
    check("the 3.1.12 service worker is there to compare", "pc-app-v1" in OLD_SW)
    check("the test can shorten the wait before filling a set", "fill(v, 20000)" in (ROOT / "sw.js").read_text(encoding="utf-8"))
    site = Path(tempfile.mkdtemp()) / "site"
    shutil.copytree(ROOT, site, ignore=shutil.ignore_patterns(".git", "voc_ft*", "tests"))
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(site)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()

        # a phone that has the app from before 3.1.13
        NOW["old_sw"] = True
        ctx = browser.new_context(**p.devices["Pixel 7"])
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base)
        ready(page)
        page.wait_for_function("navigator.serviceWorker.controller", timeout=20000)
        check("before: the old saved copies are there", "pc-app-v1" in page.evaluate("caches.keys()"))

        # 3.1.13 arrives: the new service worker saves version A's set, then throws the old copies away
        NOW["old_sw"] = False
        page.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update())")
        check("the new service worker saves a complete set", complete(page, "A"))
        page.wait_for_function("navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL.endsWith('sw.js')")
        page.wait_for_timeout(500)
        keys = page.evaluate("caches.keys()")
        check("…and the copies from before 3.1.13 are gone", "pc-app-v1" not in keys, str(keys))
        # the next start (Chrome may still hold the old worker's files in its memory for this tab: see sw.js askAgain)
        page.close()
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base)
        ready(page)
        check("a start runs version A throughout", running(page) == "90.0.1 A", running(page))

        # an upload while GitHub still hands out old copies (what broke 3.1.11)
        upload("B")
        NOW["stale"] = True
        page.reload()
        ready(page)
        check("GitHub's old copies: the start still runs B throughout", running(page) == "90.0.2 B", running(page))
        log = page.evaluate("localStorage.getItem('pc-errlog')")
        check("…without loading once more or a problem noted", not log or log == "[]", log)
        check("…and B's set gets complete", complete(page, "B"))
        NOW["stale"] = False

        # an upload on a weak signal: one file is slow; it waits for C rather than taking B's saved copy
        upload("C")
        NOW["slow"] = "/js/state.js"
        page.reload()
        ready(page)
        check("weak signal for one file: the start still runs C throughout", running(page) == "90.0.3 C", running(page))
        NOW["slow"] = None
        check("…and C's set gets complete", complete(page, "C"))
        page.wait_for_timeout(500)
        keys = page.evaluate("caches.keys()")
        check("older sets are thrown away", [k for k in keys if k.startswith("pc-app-set-")] == ["pc-app-set-90.0.3"], str(keys))

        # offline: the newest complete set, all of it
        ctx.set_offline(True)
        page.reload()
        ready(page)
        check("offline: runs C throughout", running(page) == "90.0.3 C", running(page))
        page.goto(base + "?tenor")
        ready(page)
        check("offline: a part link opens the same set", running(page) == "90.0.3 C", running(page))
        ctx.set_offline(False)

        # Keys stays outside the sets
        page.goto(base + "keys/")
        page.wait_for_load_state("load")
        check("Keys still opens", page.locator("#ver").count() == 1)
        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
