"""A member's side of suggestions: Suggest my edits, cancelling edits, updates over unsent edits, asking to become an approver.

Run from the repository folder:  python3 tests/test_suggest.py   (needs: pip install playwright, and Node)
The inbox and Dropbox are the pretend ones of test_sharing.py. Made-up data only.
"""
import functools
import json
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready
from test_sharing import DROPBOX, INBOX_URL, SONG, STATE, World

LIVE = "[[150, 300, 500, 700].map(i => S.tM[i]), S.lyrics.map(l => [l.t, l.text])]"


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

        def tap(page, name):
            page.locator("#dlgView").get_by_role("button", name=name, exact=True).first.click()

        def settle(page):
            page.wait_for_function("$('#busyView').hidden", timeout=15000)
            page.wait_for_timeout(500)

        def share(page):
            with page.expect_download() as d:
                page.evaluate("S.part = 'Tenor'; void backupLibrary('Tenor.zip')")
            path = Path(tempfile.mkdtemp()) / "Tenor.zip"
            d.value.save_as(path)
            world.zip = path.read_bytes()
            page.wait_for_timeout(300)

        def open_song(page, name):
            page.evaluate("async (name) => { const s = (await libMeta()).find(x => x.name === name); await openLibSong(s.id); }", name)
            page.wait_for_timeout(400)

        def edit(page, a, b, semitones):
            page.evaluate("([a, b, d]) => { for (let i = a; i < b; i++) S.tM[i] += d; targetEdited(); }", [a, b, semitones])
            page.wait_for_timeout(900)

        def newer(page, name):
            """The moderator changes a song and shares again."""
            page.evaluate("""async (name) => { const s = (await libList()).find(x => x.name === name); const c = new Float32Array(s.contour);
                for (let i = 650; i < 750; i++) c[i] -= 1; s.contour = c.buffer; s.updated = Date.now(); await libPutRaw(s); }""", name)
            share(page)

        def update(page):
            page.evaluate("(url) => { window.upd = 'busy'; void addFromLink({ url, part: 'Tenor', slug: 'tenor' }).then(r => { window.upd = r; }); }", DROPBOX)

        updated = lambda page: page.wait_for_function("window.upd !== 'busy'", timeout=20000)
        hidden = lambda page, sel: page.evaluate("(s) => document.querySelector(s).hidden", sel)
        text = lambda page, sel: page.evaluate("(s) => document.querySelector(s).textContent", sel)
        press = lambda page, sel: page.evaluate("(s) => document.querySelector(s).click()", sel)
        waiting = lambda: world.get(action="list", key="review-test")["list"]

        def member():
            page = phone("?tenor")
            page.wait_for_function("/shared with you/.test($('#linkIntro').textContent)", timeout=15000)
            page.locator("#linkGo").click()
            page.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
            page.locator("#dlgBtns button.primary").click()
            page.wait_for_function("/Downloaded/.test($('#linkText').textContent)", timeout=30000)
            page.wait_for_timeout(900)
            return page

        mod = phone(**{"pc-sugurl": INBOX_URL, "pc-sugkey": "review-test"})
        mod.evaluate(SONG, ["Morning", 1])
        mod.evaluate(SONG, ["Evening", 2])
        share(mod)
        mem = member()

        # ---------- the buttons follow the edits ----------
        open_song(mem, "Morning")
        shared = mem.evaluate(LIVE)
        all_hidden = lambda: all(hidden(mem, s) for s in ("#edSuggest", "#lyrSuggest", "#edDiscard", "#edLyrDiscard", "#lyrDiscard"))
        check("nothing changed: nothing to suggest", all_hidden())
        edit(mem, 250, 350, 1)
        check("a note edit: Suggest and Cancel note edits", text(mem, "#edSuggest") == "Suggest my edits (1)" and not hidden(mem, "#edDiscard") and hidden(mem, "#edLyrDiscard"))
        mem.evaluate("S.lyrics[0].t = 1.5; lyrChanged()")
        mem.wait_for_timeout(300)
        check("a lyric edit too: both editors offer it", text(mem, "#lyrSuggest") == "Suggest my edits (2)" and not hidden(mem, "#lyrDiscard") and not hidden(mem, "#edLyrDiscard"))

        # ---------- cancelling edits ----------
        press(mem, "#edDiscard")
        check("Cancel note edits asks for a second tap", text(mem, "#edDiscard").startswith("Tap again") and mem.evaluate(LIVE)[0] != shared[0])
        press(mem, "#edDiscard")
        mem.wait_for_timeout(300)
        check("the second tap puts the shared notes back, lyrics stay", mem.evaluate(LIVE) == [shared[0], [[1.5, "la la"], [4, "lu lu"]]], str(mem.evaluate(LIVE)))
        press(mem, "#lyrDiscard")
        press(mem, "#lyrDiscard")
        mem.wait_for_timeout(600)
        check("the same for lyrics", mem.evaluate(LIVE) == shared and all_hidden() and text(mem, "#lyrDiscard") == "Cancel my edits")

        # ---------- lines without a time ----------
        mem.evaluate("S.lyrics.push({ t: null, text: 'new' }); lyrChanged()")
        mem.wait_for_timeout(300)
        check("a line without a time blocks sending and says why", mem.evaluate("$('#edSuggest').disabled") and "no time yet" in text(mem, "#sugState"), text(mem, "#sugState"))
        mem.evaluate("suggestCurrent()")
        check("also when asked directly", "no time yet" in text(mem, "#status") and waiting() == [])
        mem.evaluate("S.lyrics.pop(); lyrChanged()")
        mem.wait_for_timeout(600)
        mem.evaluate("suggestCurrent()")
        check("no edits: says so", "no new edits" in text(mem, "#status"), text(mem, "#status"))

        # ---------- sending ----------
        edit(mem, 250, 350, 1)
        mem.evaluate("void suggestCurrent()")
        check("asks before sending", "can't be taken back" in mem.inner_text("#dlgView"))
        tap(mem, "Not yet")
        mem.wait_for_timeout(200)
        check("Not yet sends nothing", waiting() == [] and not hidden(mem, "#edSuggest"))
        mem.evaluate("void suggestCurrent()")
        tap(mem, "Send to the moderator")
        settle(mem)
        check("sent: the state is shown instead of the button", len(waiting()) == 1 and hidden(mem, "#edSuggest") and text(mem, "#sugState") == "Suggestion sent", text(mem, "#sugState"))
        world.ask({"post": json.dumps({"action": "review", "key": "review-test", "id": waiting()[0]["id"], "status": "accepted"})})
        mem.evaluate("pollSugStatus()")
        mem.wait_for_timeout(300)
        check("accepted: says it comes with the next update", text(mem, "#sugState") == "✓ Suggestion accepted, comes with the next update", text(mem, "#sugState"))

        # ---------- an update over edits that were not sent ----------
        open_song(mem, "Evening")
        edit(mem, 250, 350, 2)
        mine = mem.evaluate(STATE, "Evening")
        newer(mod, "Evening")
        update(mem)
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        check("an update asks about edits not sent yet", "Evening" in mem.inner_text("#dlgView") and "have not been sent" in mem.inner_text("#dlgView"))
        tap(mem, "Later")
        updated(mem)
        check("Later: the edits stay", mem.evaluate(STATE, "Evening") == mine and "postponed" in text(mem, "#status"), text(mem, "#status"))
        update(mem)
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        # the inbox refuses: the edits must not be lost
        mem.context.route(INBOX_URL + "*", lambda route: route.fulfill(json={"ok": False, "error": "too big"}, headers={"Access-Control-Allow-Origin": "*"}))
        tap(mem, "Send them, then update")
        updated(mem)
        check("sending failed: no update, the edits stay, says why", mem.evaluate(STATE, "Evening") == mine and "too big" in text(mem, "#status"), text(mem, "#status"))
        mem.context.unroute(INBOX_URL + "*")
        if mem.evaluate(STATE, "Evening") == mine:
            update(mem)
            mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
            tap(mem, "Send them, then update")
            updated(mem)
        mem.wait_for_timeout(600)
        check("Send them, then update does both", [x["songName"] for x in waiting()] == ["Evening"] and mem.evaluate(STATE, "Evening") == mod.evaluate(STATE, "Evening"))
        edit(mem, 450, 550, 1)
        newer(mod, "Evening")
        update(mem)
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        tap(mem, "Discard my edits")
        updated(mem)
        mem.wait_for_timeout(600)
        check("Discard: the shared version replaces them", mem.evaluate(LIVE) == mod.evaluate(STATE, "Evening") and len(waiting()) == 1)

        # ---------- declined while there is no room to save the song: put back at the next check (3.16.4) ----------
        shared = mem.evaluate(LIVE)
        edit(mem, 450, 550, 1)
        mem.evaluate("void suggestCurrent(true)")
        settle(mem)
        world.ask({"post": json.dumps({"action": "review", "key": "review-test", "id": mem.evaluate("sugList()[0].id"), "status": "rejected"})})
        mem.evaluate("() => { window.realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new Error('full'); }; }")
        mem.evaluate("pollSugStatus()")
        check("no room: the decision is not marked as handled", mem.evaluate("sugList()[0].status") == "sent" and mem.evaluate(LIVE) != shared, mem.evaluate("sugList()[0].status"))
        mem.evaluate("() => { IDBObjectStore.prototype.put = window.realPut; }")
        mem.evaluate("pollSugStatus()")
        mem.wait_for_timeout(500)
        check("room again: marked, and the shared notes are back", mem.evaluate("sugList()[0].status") == "rejected" and mem.evaluate(LIVE) == shared, str(mem.evaluate(LIVE)))

        # ---------- asking to become an approver ----------
        mem.evaluate("reqSend()")
        check("a request needs a name", "Type your name" in text(mem, "#reqText"))
        mem.evaluate("$('#reqName').value = 'Test Person'; void reqSend()")
        settle(mem)
        check("after sending: waiting for the moderator", hidden(mem, "#reqForm") and "as Test Person (Tenor)" in text(mem, "#reqText"), text(mem, "#reqText"))
        mod.evaluate("reqFetch()")
        check("the moderator is told", text(mod, "#reqDot") == "1 approver request" and "Test Person (Tenor) asks" in text(mod, "#status"), text(mod, "#status"))
        mod.evaluate("[...document.querySelectorAll('#reqList button')].find(b => b.textContent === 'Decline').click()")
        settle(mod)
        check("declined: the list is empty", hidden(mod, "#reqAdmin") and "declined" in text(mod, "#status"))
        mem.evaluate("reqPoll()")
        check("the member can ask again later", not hidden(mem, "#reqForm") and "said no" in text(mem, "#reqText"), text(mem, "#reqText"))

        check("the app contacted no other sites", not world.strangers, str(world.strangers))
        check("no page errors", not errors, str(errors))
        browser.close()
    world.node.stdin.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
