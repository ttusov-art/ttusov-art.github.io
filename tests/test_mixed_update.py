"""Old and new files mixed just after an update (3.1.11: GitHub still handed out an old file for a few minutes, and the
app did not start). js/errors.js then throws the saved copies away and loads once more by itself; if that fails too,
the usual banner with Reload shows. The piano sounds stay saved.

Run from the repository folder:  python3 tests/test_mixed_update.py   (needs: pip install playwright)
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed

# an "old" open-song.js: it lacks the names the new index.html imports
OLD_FILE = "export const nothingHere = 1;\n"

CACHES = """async () => { const a = await caches.open('pc-app-v1'); await a.put('/old-copy', new Response('old'));
  const g = await caches.open('pc-grand-v1'); await g.put('/piano-note', new Response('note')); }"""


def run(browser, port, broken_times):
    """loads the app; open-song.js is "old" the first broken_times times. Returns what happened."""
    ctx = browser.new_context(service_workers="block")
    page = ctx.new_page()
    loads, served = [], {"old": 0}

    def route(r):
        if served["old"] < broken_times:
            served["old"] += 1
            r.fulfill(status=200, content_type="text/javascript", body=OLD_FILE)
        else:
            r.continue_()

    page.on("framenavigated", lambda f: f == page.main_frame and loads.append(f.url))
    page.goto(f"http://localhost:{port}/robots-none")   # same site, so the caches belong to it
    page.evaluate(CACHES)
    page.route("**/js/ui/open-song.js", route)
    page.goto(f"http://localhost:{port}/")
    # wait until the app has started or the banner shows, not a fixed time: errors.js pauses 1.5 s before it loads
    # again, and on a busy machine the second start came just after a fixed 6 s (3.2.20: 2 of 5 runs failed)
    # (a reload in between ends a wait with an error: then wait again, until 15 s have passed)
    import time
    end = time.time() + 15
    page.wait_for_timeout(1000)
    while time.time() < end:
        try:
            page.wait_for_function("!document.getElementById('bootView') || !!document.getElementById('errBanner')", timeout=max(500, int((end - time.time()) * 1000)), polling=200)
            break
        except Exception:
            page.wait_for_timeout(200)   # neither yet, or the page was loading again
    page.wait_for_timeout(500)
    out = {
        "loads": len([u for u in loads if not u.endswith("robots-none")]),
        "started": page.evaluate("!document.getElementById('bootView')"),
        "banner": page.evaluate("!!document.getElementById('errBanner')"),
        "errors": page.evaluate("JSON.parse(localStorage.getItem('pc-errlog') || '[]').map(x => x.version + ' | ' + x.error.slice(0, 60))"),
        "caches": page.evaluate("caches.keys()"),
        "oldCopy": page.evaluate("caches.open('pc-app-v1').then(c => c.match('/old-copy')).then(r => !!r)"),
        "note": page.evaluate("caches.open('pc-grand-v1').then(c => c.match('/piano-note')).then(r => !!r)"),
    }
    ctx.close()
    return out


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_port
    with sync_playwright() as p:
        browser = p.chromium.launch()

        s = run(browser, port, 1)
        check("an old file once: loads again by itself and starts", s["loads"] == 2 and s["started"] and not s["banner"], str(s))
        check("…the problem is noted", len(s["errors"]) == 1 and "app did not start | SyntaxError" in s["errors"][0], str(s["errors"]))
        check("…the app's saved copies are gone, the piano sounds stay", not s["oldCopy"] and s["note"], str(s))

        s = run(browser, port, 5)
        check("old again after loading again: only once, then the banner", s["loads"] == 2 and not s["started"] and s["banner"], str(s))
        check("…both tries are noted", len(s["errors"]) == 2, str(s["errors"]))

        s = run(browser, port, 0)
        check("a normal start: no extra loading", s["loads"] == 1 and s["started"] and not s["banner"] and s["errors"] == [] and s["oldCopy"], str(s))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
