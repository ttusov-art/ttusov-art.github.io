"""Share files and updates: backings, left-out songs, deleted songs, song order, whole-library backups, links.

Run from the repository folder:  python3 tests/test_updates.py   (needs: pip install playwright, and Node)
The inbox and Dropbox are the pretend ones of test_sharing.py. Made-up data only.
"""
import functools
import json
import os
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready
from test_sharing import DROPBOX, INBOX_URL, SONG, World

# the library in order: name, pitch at 3 s, first lyric time, backings with their size
LIB = """async () => sortSongs((await libList()).filter(x => x.part === 'Tenor')).map(s => [s.name, new Float32Array(s.contour)[300], s.lyrics[0].t,
  backsOf(s).map(b => b.name + ':' + b.blob.size)])"""
CHANGE = """async ([name, js]) => { const s = (await libList()).find(x => x.name === name); s.contour = new Float32Array(s.contour); new Function('s', js)(s); await libPutRaw(s); }"""


def main():
    world = World()
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []

        def phone(query="", **storage):
            ctx = browser.new_context(viewport={"width": 1000, "height": 900}, accept_downloads=True, service_workers="block")
            ctx.route("**/*", world.route)
            storage = {"t-init": "1", "pc-installtip": "0", "pc-usage": "0", **storage}
            ctx.add_init_script("if (!localStorage.getItem('t-init')) { " + "".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(v)});" for k, v in storage.items()) + " }")
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://localhost:{srv.server_port}/{query}")
            ready(page)
            return page

        text = lambda page, sel: page.evaluate("(s) => document.querySelector(s).textContent", sel)
        hidden = lambda page, sel: page.evaluate("(s) => document.querySelector(s).hidden", sel)
        press = lambda page, sel: page.evaluate("(s) => document.querySelector(s).click()", sel)
        lib = lambda page: page.evaluate(LIB)
        change = lambda page, name, js: page.evaluate(CHANGE, [name, js])

        def tap(page, name):
            page.locator("#dlgView").get_by_role("button", name=name, exact=True).first.click()

        def download(page, js):
            with page.expect_download() as d:
                page.evaluate(js)
            path = Path(tempfile.mkdtemp()) / d.value.suggested_filename
            d.value.save_as(path)
            page.wait_for_timeout(400)
            return path

        def share(page):
            world.zip = download(page, "S.part = 'Tenor'; void backupLibrary('Tenor.zip')").read_bytes()

        def look(page):
            page.evaluate("checkShared(true)")
            return text(page, "#status")

        def update(page):
            press(page, "#updBtn")
            page.wait_for_function("!$('#updBtn').disabled", timeout=20000)
            page.wait_for_timeout(500)
            return text(page, "#status")

        # ---------- the moderator's share file ----------
        mod = phone(**{"pc-sugurl": INBOX_URL, "pc-sugkey": "review-test"})
        for i, name in enumerate(("Morning", "Evening", "Night")):
            mod.evaluate(SONG, [name, i + 1])
        change(mod, "Morning", "s.backs = [{ name: 'Piano', blob: new Blob(['p'.repeat(500)], { type: 'audio/mpeg' }), sep: false }, { name: 'Band', blob: new Blob(['b'.repeat(900)], { type: 'audio/mpeg' }), sep: true }]")
        mod.evaluate("async () => { const l = sortSongs(await libList()); await saveSongOrder(['Night', 'Morning', 'Evening'].map(n => l.find(x => x.name === n))); await libMeta(); }")
        share(mod)
        everything = lib(mod)
        check("the share file is named and counted", "Saved Tenor.zip" in text(mod, "#shareText") and "3 songs" in text(mod, "#shareText"), text(mod, "#shareText"))

        # ---------- a member chooses songs ----------
        mem = phone("?tenor")
        mem.wait_for_function("/shared with you/.test($('#linkIntro').textContent)", timeout=15000)
        mem.locator("#linkGo").click()
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        check("first time: choose your songs", "Choose your songs" in mem.inner_text("#dlgView") and "Download 3 songs" in mem.inner_text("#dlgBtns"))
        mem.locator("#dlgBody input[type=checkbox]").nth([r.split("\n")[0] for r in mem.locator("#dlgBody .pick-song").all_inner_texts()].index("Evening")).uncheck()
        check("the button counts along", "Download 2 songs" in mem.inner_text("#dlgBtns"))
        mem.locator("#dlgBtns button.primary").click()
        mem.wait_for_function("/Downloaded/.test($('#linkText').textContent)", timeout=30000)
        mem.wait_for_timeout(1500)
        check("the chosen songs arrive in the moderator's order, with backings", lib(mem) == [s for s in everything if s[0] != "Evening"], str(lib(mem)))
        check("the other one is listed as not on this phone", "Not on this phone (1)" in text(mem, "#skipList") and "Evening" in text(mem, "#skipList"), text(mem, "#skipList"))
        check("a left-out song is not an update", "up to date" in look(mem), text(mem, "#status"))
        press(mem, "#skipList button")
        mem.wait_for_function("libMeta().then(l => l.length === 3)", timeout=15000)
        mem.wait_for_timeout(600)
        check("Download fetches it later", lib(mem) == everything and hidden(mem, "#skipList"), str(lib(mem)))

        # ---------- an update ----------
        change(mod, "Night", "s.contour[300] = 70; s.updated = Date.now()")
        mod.evaluate(SONG, ["Dawn", 4])
        mod.evaluate("async () => { const l = sortSongs(await libList()); await saveSongOrder(['Dawn', 'Evening', 'Morning', 'Night'].map(n => l.find(x => x.name === n))); await libMeta(); }")
        share(mod)
        said = look(mem)
        check("an update says what is new", "1 new song and 1 changed song and a new song order" in said and text(mem, "#updLbl") == "Update Tenor", said)
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        check("new songs can be chosen", "New songs in Tenor" in mem.inner_text("#dlgView"))
        mem.locator("#dlgBtns button.primary").click()
        mem.wait_for_function("!$('#updBtn').disabled && /Update finished/.test($('#status').textContent)", timeout=20000)
        mem.wait_for_timeout(500)
        check("after the update both libraries are the same", lib(mem) == lib(mod) and "1 added, 1 updated" in text(mem, "#status"), text(mem, "#status"))
        check("the Update button is gone", hidden(mem, "#updBtn"))

        # ---------- a deleted backing, a deleted song ----------
        change(mem, "Morning", "s.delBacks = [{ name: 'Piano', sep: false, size: 500 }]; s.backs = s.backs.filter(b => b.name !== 'Piano')")
        mem.evaluate("""async () => { const s = (await libList()).find(x => x.name === 'Evening'); localStorage.setItem('pc-del-songs', JSON.stringify([s.uid])); await libDel(s.id); await libMeta(); }""")
        mem.evaluate("localStorage.setItem('pc-restore-backs', '0')")
        check("deleted things stay deleted when you chose that", "up to date" in look(mem), text(mem, "#status"))
        mem.evaluate("localStorage.setItem('pc-restore-backs', '1')")
        check("otherwise they count as an update", "1 new song and 1 changed song" in look(mem), text(mem, "#status"))
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        mem.locator("#dlgBtns button.primary").click()
        mem.wait_for_function("!$('#updBtn').disabled && /Update finished/.test($('#status').textContent)", timeout=20000)
        mem.wait_for_timeout(500)
        check("and come back", lib(mem) == lib(mod), str(lib(mem)))

        # ---------- edits not sent yet, and only a backing comes back ----------
        change(mem, "Morning", """s.contour[300] = 72; s.delBacks = [{ name: 'Piano', sep: false, size: 500 }]; s.backs = s.backs.filter(b => b.name !== 'Piano');
            s.backs.push({ name: 'My own', blob: new Blob(['mine'], { type: 'audio/mpeg' }), sep: false })""")
        look(mem)
        update(mem)
        song = next(x for x in lib(mem) if x[0] == "Morning")
        check("a backing comes back, my edits and my own backing stay", song[1] == 72 and sorted(song[3]) == ["Band:900", "My own:4", "Piano:500"], str(song))
        check("then nothing is left to update", "up to date" in look(mem), text(mem, "#status"))

        # ---------- a postponed update ----------
        change(mem, "Morning", "s.contour[300] = 73")
        change(mod, "Morning", "s.contour[300] = 50; s.updated = Date.now()")
        share(mod)
        look(mem)
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        tap(mem, "Later")
        mem.wait_for_function("!$('#updBtn').disabled", timeout=20000)
        mem.wait_for_timeout(300)
        check("postponed: the Update button stays, as the text says", "tap Update again" in text(mem, "#status") and not hidden(mem, "#updBtn"), text(mem, "#status"))
        look(mem)
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        tap(mem, "Discard my edits")
        mem.wait_for_function("!$('#updBtn').disabled", timeout=20000)
        mem.wait_for_timeout(500)
        check("later on it goes through", next(x for x in lib(mem) if x[0] == "Morning")[1] == 50 and hidden(mem, "#updBtn"), text(mem, "#status"))

        # ---------- problems ----------
        good, world.zip = world.zip, b"not a zip at all, but long enough to look at" * 5
        check("a broken file is named", "Could not check Tenor" in look(mem), text(mem, "#status"))
        world.zip = good

        # ---------- a backup of everything, on another phone ----------
        mem.evaluate("localStorage.setItem('pc-bookmarks', JSON.stringify([{ id: 'bm1', name: 'Hard spot', a: 1, b: 2 }]))")
        backup = download(mem, "void backupLibrary(null, $('#fullBackup'), $('#restText'))")
        check("the backup has the date in its name", backup.name.startswith("Part Coach library 20"), backup.name)
        new = phone()
        new.set_input_files("#restFile", str(backup))
        new.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        check("restoring asks which songs first", "exactly as it is in the file" in new.inner_text("#dlgView") and "Restore 4 songs" in new.inner_text("#dlgBtns"), new.inner_text("#dlgView"))
        tap(new, "Restore 4 songs")
        new.wait_for_function("$('#busyView').hidden && /Done|Restore f/.test($('#restText').textContent)", timeout=20000)
        new.wait_for_timeout(400)
        check("songs and bookmarks arrive", lib(new) == lib(mem) and "bm1" in new.evaluate("localStorage.getItem('pc-bookmarks')"), text(new, "#restText"))

        # ---------- only some songs of a backup (3.3.0) ----------
        def restore(page, file, *names):
            page.set_input_files("#restFile", str(file))
            page.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
            page.locator("#dlgBody").get_by_role("button", name="Select none").click()
            none = page.locator("#dlgBtns button.primary").is_disabled()
            for n in names:
                page.locator("#dlgBody .pick-song", has_text=n).locator("input").check()
            return none

        few = phone()
        check("with nothing ticked there is nothing to restore", restore(few, backup))
        tap(few, "Cancel")
        few.wait_for_timeout(300)
        check("Cancel restores nothing, no bookmarks either", lib(few) == [] and not few.evaluate("localStorage.getItem('pc-bookmarks')") and "Nothing restored" in text(few, "#restText"), text(few, "#restText"))
        restore(few, backup, "Evening")
        tap(few, "Restore 1 song")
        few.wait_for_function("$('#busyView').hidden && /Done|Restore f/.test($('#restText').textContent)", timeout=20000)
        check("one song is put back, the others are not", [s[0] for s in lib(few)] == ["Evening"] and "1 added" in text(few, "#restText"), text(few, "#restText"))
        check("a bookmark of a song left out does not come along", not few.evaluate("localStorage.getItem('pc-bookmarks')") or "bm1" not in few.evaluate("localStorage.getItem('pc-bookmarks')"))

        # ---------- a new season: old songs leave the share file (3.3.0) ----------
        drop = """async (names) => { for (const s of await libList()) if (names.includes(s.name)) await libDel(s.id); await libMeta(); }"""
        old_zip = download(mod, "S.part = 'Tenor'; void backupLibrary('Old season.zip')")
        mem.evaluate(SONG, ["My own song", 6])  # not from the link
        change(mem, "Night", "s.contour[300] = 74")  # my own edit
        mem.evaluate("async () => { const s = (await libMeta()).find(x => x.name === 'Morning'); await openLibSong(s.id); }")
        mod.evaluate(drop, ["Morning", "Evening", "Night"])
        mod.evaluate(SONG, ["Spring", 5])
        share(mod)
        check("the check names the old songs", "1 new song and 3 old songs no longer shared" in look(mem), text(mem, "#status"))
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        tap(mem, next(b for b in mem.locator("#dlgBtns button").all_inner_texts() if b.startswith("Download")))
        mem.wait_for_function("!$('#dlgView').hidden && $('#dlgTitle').textContent === 'Remove old songs?'", timeout=20000)
        rows = mem.locator("#dlgBody .pick-song")
        ticks = {r.inner_text().split("\n")[0]: r.locator("input").is_checked() for r in rows.all()}
        check("it lists the old songs; one with my own edits has no tick", ticks == {"Morning": True, "Evening": True, "Night": False} and "your own edits" in mem.inner_text("#dlgBody"), str(ticks))
        check("Enter does not remove", mem.evaluate("document.activeElement.textContent") == "Keep them all", mem.evaluate("document.activeElement.textContent"))
        for w in (340, 360, 412):
            mem.set_viewport_size({"width": w, "height": 800})
            box = mem.evaluate("[...document.querySelectorAll('#dlgBtns button, #dlgBody .pick-song, #dlgBody .pick-all button')].map(e => e.getBoundingClientRect()).every(r => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)")
            check(f"the window fits at {w} px", box)
        if os.environ.get("SHOTS_DIR"):
            mem.set_viewport_size({"width": 360, "height": 800})
            mem.screenshot(path=os.environ["SHOTS_DIR"] + "old-songs.png")
        mem.set_viewport_size({"width": 1000, "height": 900})
        mem.keyboard.press("Escape")
        mem.wait_for_function("!$('#updBtn').disabled", timeout=20000)
        check("closing it removes nothing, and it asks again", len(lib(mem)) == 6 and "3 old songs" in look(mem), text(mem, "#status"))
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        tap(mem, next(b for b in mem.locator("#dlgBtns button").all_inner_texts() if b.startswith("Remove 2 songs")))
        mem.wait_for_function("!$('#updBtn').disabled", timeout=20000)
        mem.wait_for_function("$('#songName').textContent !== 'Morning'", timeout=20000)
        names = sorted(s[0] for s in lib(mem))
        check("the ticked songs are gone; new, own and kept songs stay", names == ["Dawn", "My own song", "Night", "Spring"], str(names))
        check("the open song was removed: another one of the part is open", mem.evaluate("S.cur && S.cur.libId != null") and mem.inner_text("#songName") in names, mem.inner_text("#songName"))
        check("a kept song is not asked about again", "up to date" in look(mem), text(mem, "#status"))
        check("the moderator is never asked", mod.evaluate("(async () => { await checkShared(true); return S.updReady.length; })()") == 0)

        # one old song comes back from last season's zip, and reaches the member again
        restore(mod, old_zip, "Evening")
        tap(mod, "Restore 1 song")
        mod.wait_for_function("$('#busyView').hidden && /Done|Restore f/.test($('#restText').textContent)", timeout=20000)
        check("the moderator reuses one old song", sorted(s[0] for s in lib(mod)) == ["Dawn", "Evening", "Spring"], str(lib(mod)))
        share(mod)
        check("the member gets it as a new song", "1 new song" in look(mem) and "old song" not in text(mem, "#status"), text(mem, "#status"))
        press(mem, "#updBtn")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        mem.locator("#dlgBtns button.primary").click()
        mem.wait_for_function("!$('#updBtn').disabled", timeout=20000)
        mem.wait_for_function("libMeta().then(l => l.some(x => x.name === 'Evening'))", timeout=15000)
        check("and it is back on the phone", mem.locator("#dlgView").is_hidden())

        # ---------- sharing the link ----------
        mod.evaluate("Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } }, configurable: true })")
        mod.evaluate("$('#shareIn').value = 'nonsense'; $('#shareGo').click()")
        mod.wait_for_timeout(200)
        check("a wrong link is refused", "does not look like a link" in text(mod, "#shareText"))
        mod.evaluate("(u) => { $('#shareIn').value = u; $('#shareGo').click(); }", DROPBOX)
        mod.wait_for_function("window.copied", timeout=8000)
        check("the short link is copied", mod.evaluate("window.copied").endswith("/?tenor"), mod.evaluate("window.copied"))
        links = json.loads(download(mod, "$('#linksMake').click()").read_text(encoding="utf-8"))
        check("links.json has the part and the inbox", links == {"tenor": {"part": "Tenor", "url": DROPBOX}, "_suggest": INBOX_URL}, str(links))
        bad = phone("?nowhere")
        bad.wait_for_timeout(500)
        check("an unknown short link says so", "not set up yet" in text(bad, "#status"), text(bad, "#status"))
        world.links_up = False
        off = phone("?tenor")
        off.wait_for_timeout(500)
        check("without a connection the link is not blamed", "no connection" in text(off, "#status"), text(off, "#status"))

        check("the app contacted no other sites", not world.strangers, str(world.strangers))
        check("no page errors", not errors, str(errors))
        browser.close()
    world.node.stdin.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
