"""Moving to another phone (Settings → My things), and a device without room: nothing says "saved" or "loaded" when it was not (3.16.2).

Run from the repository folder:  python3 tests/test_my_things.py   (needs: pip install playwright, and Node)
The inbox is the pretend one of test_sharing.py. Made-up data only.
"""
import functools
import json
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready
from test_sharing import INBOX_URL, SONG, World

# a song from the choir's link, with an edit that was not sent
EDITED = """async (name) => { const s = (await libList()).find(x => x.name === name), c = new Float32Array(s.contour);
  s.base = { updated: 1, contour: Float32Array.from(c), lyrics: s.lyrics }; for (let i = 250; i < 350; i++) c[i] += 2; s.contour = c.buffer; await libPutRaw(s); }"""
# fills localStorage to the last letter
FULL = "() => { let s = 'x'.repeat(1 << 20), n = 0; while (s) { try { localStorage.setItem('full' + n++, s); } catch (e) { s = s.slice(0, s.length >> 1); } } }"
SETTINGS = {"pc-back-muted": "1", "pc-take-muted": "1", "pc-guide-muted": "1", "pc-tone-muted": "0", "pc-volguide": "0.3", "pc-lyr": "0", "pc-lyr-open": "1", "pc-edinfo": "0",
            "pc-timmarks": "off", "pc-keysound": "tone", "pc-tonesound": "tone", "pc-ignoreoct": "1", "pc-win": "7", "pc-mic": "some-mic"}


def main():
    world = World()
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    folder = Path(tempfile.mkdtemp())
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []

        def phone(**storage):
            ctx = browser.new_context(viewport={"width": 1000, "height": 900}, accept_downloads=True, service_workers="block")
            ctx.route("**/*", world.route)
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.files = []
            page.on("download", lambda d: page.files.append(d))
            address = f"http://localhost:{srv.server_port}/"
            page.goto(address + "README.md")  # the same address without the app: set the storage first
            page.evaluate("(s) => { for (const k in s) localStorage.setItem(k, s[k]); }", {"pc-installtip": "0", "pc-usage": "0", "pc-parts": '["Tenor"]', **storage})
            page.goto(address)
            ready(page)
            return page

        def text(page, sel):
            return page.evaluate("(s) => document.querySelector(s).textContent", sel)

        def tap(page, name):
            page.locator("#dlgView").get_by_role("button", name=name, exact=True).click()

        def dialog(page, title):
            page.wait_for_function("(t) => !$('#dlgView').hidden && $('#dlgTitle').textContent === t", arg=title, timeout=10000)

        def reloaded(page, button):
            """Press a button that reloads the app, and wait for the new page (the old one stays 0.7 s)."""
            page.evaluate("window.oldPage = true")
            tap(page, button)
            page.wait_for_function("!window.oldPage")
            ready(page)

        def waiting():
            return world.get(action="list", key="review-test")["list"]

        def member(name):
            page = phone(**{"pc-sugurl": INBOX_URL, "pc-bookmarks": json.dumps([{"id": f"b{i}", "uid": "u", "song": "x", "name": f"Spot {i}", "a": i, "b": None} for i in range(30)]), "pc-timmarks": "off"})
            page.evaluate(SONG, [name, 1])
            page.evaluate(EDITED, name)
            page.evaluate("document.querySelector('#meSave').click()")
            dialog(page, "Edits not sent yet")
            return page

        # ---------- the inbox refuses ----------
        mem = member("Morning")
        refuse = lambda route: route.fulfill(json={"ok": False, "error": "too big"}, headers={"Access-Control-Allow-Origin": "*"})
        mem.context.route(INBOX_URL + "*", refuse)
        tap(mem, "Send them, then save")
        dialog(mem, "Not sent")
        said = text(mem, "#dlgBody")
        check("not sent: names the song and the reason, saves nothing", "Morning" in said and "too big" in said and not mem.files, said)
        tap(mem, "Cancel")
        mem.wait_for_function("$('#meText').textContent === 'Nothing saved.'")
        check("Cancel saves nothing", not mem.files)
        mem.evaluate("document.querySelector('#meSave').click()")
        dialog(mem, "Edits not sent yet")
        tap(mem, "Send them, then save")
        dialog(mem, "Not sent")
        mem.context.unroute(INBOX_URL + "*", refuse)
        tap(mem, "Try again")
        mem.wait_for_function("$('#meText').textContent.startsWith('Saved ')", timeout=10000)
        mem.wait_for_timeout(300)
        check("Try again sends it, then saves the file", [x["songName"] for x in waiting()] == ["Morning"] and len(mem.files) == 1, str(waiting()))
        things = folder / "things.json"
        mem.files[0].save_as(things)

        # ---------- no internet ----------
        mem = member("Evening")
        world.inbox_up = False
        tap(mem, "Send them, then save")
        mem.wait_for_function("$('#meText').textContent.startsWith('Saved ')", timeout=10000)
        check("no internet: says that it waits, not that it was sent", "1 suggestion could not go out yet" in text(mem, "#status"), text(mem, "#status"))
        mem.wait_for_timeout(300)
        mem.files[0].save_as(folder / "waiting.json")
        check("and the waiting suggestion is in the file", "Evening" in json.loads((folder / "waiting.json").read_text())["ls"]["pc-sugq"])

        # ---------- no internet and no room ----------
        mem = member("Noon")
        mem.evaluate(FULL)
        tap(mem, "Send them, then save")
        dialog(mem, "Not sent")
        check("no internet and no room: the edit does not count as sent", "no room" in text(mem, "#dlgBody") and not mem.files, text(mem, "#dlgBody"))
        check("it is still an edit to send", mem.evaluate("(async () => { const s = (await libList())[0]; return [!!s.sent, sugQueue().length]; })()") == [False, 0])
        tap(mem, "Cancel")
        world.inbox_up = True

        # ---------- loading ----------
        new = phone()
        new.set_input_files("#meLoad", str(things))
        dialog(new, "Load your things?")
        check("the question counts the bookmarks", "30 bookmarks" in text(new, "#dlgBody"), text(new, "#dlgBody"))
        reloaded(new, "Load")
        got = new.evaluate("[JSON.parse(localStorage.getItem('pc-bookmarks')).length, S.timMarks]")
        check("loaded: bookmarks and settings are there", got == [30, "off"], str(got))

        new = phone()
        new.evaluate(FULL)
        new.set_input_files("#meLoad", str(things))
        dialog(new, "Load your things?")
        tap(new, "Load")
        dialog(new, "Not everything was loaded")
        said = text(new, "#dlgBody") + text(new, "#meText")
        check("no room: says what is missing and to keep the old phone", "30 bookmarks" in said and "Keep your old phone" in said and "Loaded." not in said, said)

        # ---------- settings ----------
        new.evaluate("() => { $('#lockUrl').value = '%s'; localStorage.removeItem('full0'); localStorage.setItem('pc-sugurl', $('#lockUrl').value); }" % INBOX_URL)
        new.evaluate(FULL.replace("'full'", "'more'"))
        new.evaluate("() => { $('#sugKeyIn').value = 'review-test'; $('#adminUnlock').click(); }")
        new.wait_for_function("/no room|not right|Could not/.test($('#lockText').textContent)", timeout=8000)
        check("a review key that could not be kept does not unlock", "no room to keep it" in text(new, "#lockText") and new.evaluate("localStorage.getItem('pc-sugkey')") is None, text(new, "#lockText"))
        was = new.evaluate("document.querySelector('#restoreBacksOn').checked")
        new.evaluate("document.querySelector('#restoreBacksOn').click()")
        check("a switch that could not be saved goes back and says so", "Couldn’t save" in text(new, "#status") and new.evaluate("document.querySelector('#restoreBacksOn').checked") == was, text(new, "#status"))
        reloaded(new, "Reload the app")
        page = phone(**SETTINGS)
        got = page.evaluate("""[S.backMuted, S.takeMuted, S.guideMuted, S.toneMuted, +$('#volGuide').value, S.lyrShow, $('#lyrPanel').open, $('#selInfo').hidden,
            S.timMarks, S.keySound, S.toneSound, S.ignoreOct, S.micId]""")
        check("every saved setting is back after a start", got == [True, True, True, False, 0.3, False, True, True, "off", "tone", "tone", True, "some-mic"], str(got))

        # ---------- the last song does not open ----------
        page.evaluate("async () => { const id = await libPut({ name: 'Broken', part: 'Tenor', created: 1, dur: 1, sr: 24000, lyrics: [], backs: [] }); localStorage.setItem('pc-last', String(id)); }")
        page.reload()
        ready(page)
        check("a last song that is damaged: the warm-up opens and says why", "Your last song could not be opened" in text(page, "#status"), text(page, "#status"))
        page.evaluate("localStorage.setItem('pc-last', '999')")
        page.reload()
        ready(page)
        check("a last song that was deleted needs no message", "could not be opened" not in text(page, "#status"), text(page, "#status"))

        check("no page errors", not errors, str(errors))
        browser.close()
    world.node.stdin.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
