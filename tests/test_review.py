"""Reviewing changes: the review bar, the moderator's inbox, approvers, "sounds off" reports and "your own edits".

Run from the repository folder:  python3 tests/test_review.py   (needs: pip install playwright, and Node)
The inbox and Dropbox are the pretend ones of test_sharing.py. Made-up data only.
"""
import functools
import json
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready
from test_sharing import INBOX_URL, SONG, STATE, World

# a member's suggestion for a song: what differs after the given edit
MAKE = """async ([name, id, edit]) => { const { lineDiff, lyricDiff } = await import('/js/lib/diff.js');
  const s = (await libList()).find(x => x.name === name), a = new Float32Array(s.contour), b = Float32Array.from(a);
  const tt = Float32Array.from(a, (_, i) => i * s.hop + s.t0), l = s.lyrics.map(x => ({ t: x.t, text: x.text }));
  for (const [i0, i1, d] of edit.notes || []) for (let i = i0; i < i1; i++) b[i] += d;
  return { action: 'suggest', id, dev: 'someoneelse1', part: 'Tenor', songUid: s.uid, songName: name, baseUpdated: 1,
    notes: lineDiff(a, b, tt), lyrics: lyricDiff(l, edit.lyrics || l) }; }"""
LIVE = "[[150, 300, 500, 700].map(i => S.tM[i]), S.lyrics.map(l => [l.t, l.text])]"
VIOLET = """() => { const c = [...document.querySelectorAll('.lane-wrap canvas')][0], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 139 && d[i + 1] === 92 && d[i + 2] === 246) n++; return n; }"""


# the device has no room for songs any more, and has room again
NO_ROOM = "() => { window.realPut = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; }"
ROOM = "() => { IDBObjectStore.prototype.put = window.realPut; }"


def main():
    world = World()
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []

        def phone(**storage):
            ctx = browser.new_context(viewport={"width": 1000, "height": 900}, accept_downloads=True, service_workers="block")
            ctx.route("**/*", world.route)
            storage = {"t-init": "1", "pc-installtip": "0", "pc-usage": "0", "pc-sugurl": INBOX_URL, **storage}
            ctx.add_init_script("if (!localStorage.getItem('t-init')) { " + "".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(v)});" for k, v in storage.items()) + " }")
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://localhost:{srv.server_port}/")
            ready(page)
            page.evaluate(SONG, ["Morning", 1])
            page.evaluate(SONG, ["Evening", 2])
            # the same songs on every phone
            page.evaluate("""async () => { for (const s of await libList()) { s.uid = 'uid-' + s.name.toLowerCase(); await libPutRaw(s); } await libMeta(); S.part = 'Tenor'; }""")
            page.reload()
            ready(page)
            page.evaluate("S.part = 'Tenor'")
            return page

        def send(page, name, sid, **edit):
            world.ask({"post": json.dumps(page.evaluate(MAKE, [name, sid, edit]))})

        def report(sid):
            world.ask({"post": json.dumps({"action": "report", "id": sid, "part": "Tenor", "songUid": "uid-evening", "songName": "Evening",
                                           "a": 3, "b": 5, "kind": "timing", "note": "too <early>", "dev": "someoneelse1"})})

        def waiting():
            return world.get(action="list", key="review-test")

        def tap(page, name):
            page.locator("#dlgView").get_by_role("button", name=name, exact=True).first.click()

        def settle(page):
            page.wait_for_function("$('#busyView').hidden", timeout=15000)
            page.wait_for_timeout(500)

        def click(page, *ids):
            for i in ids:
                page.locator(i).click()
                page.wait_for_timeout(120)

        def open_song(page, name):
            return page.evaluate("async (name) => { const s = (await libMeta()).find(x => x.name === name); return openLibSong(s.id); }", name)

        info = lambda page: page.inner_text("#sgInfo")
        status = lambda page: page.inner_text("#status")
        dialog = lambda page: "" if page.locator("#dlgView").is_hidden() else page.inner_text("#dlgView")

        # ---------- the moderator's inbox ----------
        mod = phone(**{"pc-sugkey": "review-test"})
        start = mod.evaluate(STATE, "Morning")
        new_lyrics = [{"t": 1, "text": "la la la"}, {"t": 2, "text": "new line"}, {"t": 4.5, "text": "lu lu"}]
        send(mod, "Morning", "first0000001", notes=[[250, 350, 2]], lyrics=new_lyrics)
        send(mod, "Morning", "second000001", notes=[[650, 750, 1]])
        mod.evaluate("sugFetchInbox(true)")
        check("the button counts the suggestions", mod.inner_text("#sugBtn") == "Suggestions (2)", mod.inner_text("#sugBtn"))
        click(mod, "#sugBtn")
        revs = mod.locator("#dlgBody [data-rev]")
        check("the older suggestion for a song comes first", revs.nth(0).is_enabled() and revs.nth(1).is_disabled() and "review the older suggestion" in dialog(mod))
        revs.nth(0).click()
        mod.wait_for_selector("#sugBar:not([hidden])")
        mod.wait_for_timeout(300)

        # ---------- the review bar ----------
        seen = []
        while True:
            seen.append(info(mod).split(": ", 1)[1])
            if mod.locator("#sgNext").is_disabled():
                break
            click(mod, "#sgNext")
        want = ["Lyric text: “la la” → “la la la” · 0 decided", "New lyric line: “new line” after “la la la” at 0:02.0 · 0 decided",
                "Notes 0:02.5–0:03.5 · 0 decided", "Lyric “lu lu”: 0:04.0 → 0:04.5 · 0 decided"]
        check("every change is described, in song order", seen == want, str(seen))
        check("the suggestion is drawn in violet", mod.evaluate(VIOLET) > 20, str(mod.evaluate(VIOLET)))
        click(mod, "#sgPrev")
        check("◀ goes back one change", "change 3 of 4" in info(mod))
        click(mod, "#sgAcc")
        check("Accept puts the notes in and goes on", mod.evaluate(LIVE)[0] == [56, 59, 58, 59] and "change 4 of 4" in info(mod) and "1 decided" in info(mod), info(mod))
        click(mod, "#sgUndo")
        check("↶ takes the decision back", mod.evaluate(LIVE) == start and "0 decided" in info(mod) and mod.locator("#sgUndo").is_disabled())
        click(mod, "#sgRej")
        click(mod, "#sgAll")
        check("Accept all the rest: lyrics in, declined notes not", mod.evaluate(LIVE) == [start[0], [[1, "la la la"], [2, "new line"], [4.5, "lu lu"]]], str(mod.evaluate(LIVE)))
        check("all decided: Finish is the next step", "primary" in mod.get_attribute("#sgDone", "class") and mod.locator("#sgAll").is_disabled())
        check("while reviewing nothing is saved", mod.evaluate(STATE, "Morning") == start)
        click(mod, "#sgStop")
        check("Cancel asks first", "3 changes you accepted are taken back" in dialog(mod), dialog(mod))
        tap(mod, "Keep reviewing")
        click(mod, "#sgStop")
        tap(mod, "Cancel review")
        mod.wait_for_timeout(300)
        check("cancelled: the song is as before, the suggestion waits", mod.evaluate(LIVE) == start and mod.evaluate(STATE, "Morning") == start
              and mod.locator("#sugBar").is_hidden() and len(waiting()["list"]) == 2)

        # ---------- finish: partly used ----------
        click(mod, "#sugBtn")
        revs.nth(0).click()
        mod.wait_for_selector("#sugBar:not([hidden])")
        mod.wait_for_timeout(300)
        click(mod, "#sgRej", "#sgRej", "#sgAcc", "#sgDone")
        check("the summary lists every decision", "1 accepted, 2 declined, 1 not decided" in dialog(mod) and dialog(mod).count("Declined") == 2, dialog(mod))
        mod.evaluate(NO_ROOM)
        tap(mod, "Confirm and save")
        mod.wait_for_function("$('#dlgTitle').textContent === 'The changes could not be saved' && !$('#dlgView').hidden", timeout=8000)
        check("no room for the accepted change: asks, and says nothing about saved", "Saved" not in status(mod) and mod.evaluate(STATE, "Morning") == start, status(mod))
        mod.evaluate(ROOM)
        tap(mod, "Try again")
        settle(mod)
        check("saved: only the accepted change", mod.evaluate(STATE, "Morning") == [[56, 59, 58, 59], start[1]], str(mod.evaluate(STATE, "Morning")))
        check("the member's status is partly", world.get(action="status", ids="first0000001")["status"]["first0000001"] == "partly")
        check("the song is noted as not published, with what came in", "accepted suggestion from" in mod.evaluate("$('#unpubNote').textContent") and "1 of 4" in mod.evaluate("$('#unpubNote').textContent"))
        check("the inbox opens again for the next one", "Suggestions from the choir" in dialog(mod) and revs.count() == 1 and revs.nth(0).is_enabled())
        tap(mod, "Close")

        # ---------- a change that no longer fits ----------
        open_song(mod, "Morning")
        mod.evaluate("for (let i = 650; i < 750; i++) S.tM[i] -= 3; targetEdited()")
        mod.wait_for_timeout(700)
        click(mod, "#sugBtn")
        revs.nth(0).click()
        mod.wait_for_selector("#sugBar:not([hidden])")
        mod.wait_for_timeout(300)
        check("says when you changed that part since", "you changed this part since" in info(mod), info(mod))
        click(mod, "#sgRej", "#sgDone")
        tap(mod, "Confirm and save")
        settle(mod)
        check("declined: the inbox is empty", waiting()["list"] == [] and mod.locator("#sugBtn").is_hidden() and "declined" in status(mod), status(mod))

        # ---------- "sounds off" reports: the moderator ----------
        report("report000001")
        mod.evaluate("sugFetchInbox(true)")
        click(mod, "#sugBtn")
        check("a report shows the spot and the comment as text", "0:03.0–0:05.0 · Timing" in dialog(mod) and "“too <early>”" in dialog(mod), dialog(mod))
        tap(mod, "Listen")
        mod.wait_for_function("/Reported spot/.test($('#status').textContent)", timeout=8000)
        check("Listen opens the spot as a loop", mod.evaluate("[S.loop.a, S.loop.b, S.loop.on, S.pos]") == [2.5, 5.5, True, 2.5] and mod.inner_text("#songName") == "Evening")
        click(mod, "#sugBtn")
        tap(mod, "Done")
        mod.wait_for_function("/Report closed/.test($('#status').textContent)", timeout=8000)
        check("Done closes the report", waiting()["reports"] == [] and mod.locator("#sugBtn").is_hidden())

        # ---------- your own edits ----------
        with mod.expect_download():
            mod.evaluate("void backupLibrary('Tenor.zip')")
        mod.wait_for_timeout(800)
        shared = mod.evaluate(STATE, "Evening")
        open_song(mod, "Evening")
        mod.evaluate("for (let i = 250; i < 350; i++) S.tM[i] += 1; targetEdited(); S.lyrics[1].t = 5; lyrChanged()")
        mod.wait_for_timeout(1500)
        own = lambda: mod.evaluate("$('#unpubNote .own-ed').click()")
        own()
        mod.wait_for_selector("#sugBar:not([hidden])", timeout=10000)
        mod.wait_for_timeout(300)
        check("own edits: told from your side", "Notes changed 0:02.5–0:03.5" in info(mod) and "change 1 of 2" in info(mod) and mod.inner_text("#sgAcc") == "Put back", info(mod))
        click(mod, "#sgAcc")
        check("own edits: the lyric too", "Lyric “lu lu” moved: 0:04.0 → 0:05.0" in info(mod), info(mod))
        click(mod, "#sgRej", "#sgDone")
        check("own edits: the summary", "1 change is put back" in dialog(mod), dialog(mod))
        tap(mod, "Save")
        mod.wait_for_timeout(700)
        check("own edits: Put back restores it, Keep keeps it", mod.evaluate(STATE, "Evening") == [shared[0], [[1, "la la"], [5, "lu lu"]]], str(mod.evaluate(STATE, "Evening")))
        own()
        mod.wait_for_selector("#sugBar:not([hidden])", timeout=10000)
        mod.wait_for_timeout(300)
        click(mod, "#sgAll", "#sgDone")
        tap(mod, "Save")
        mod.wait_for_timeout(700)
        check("own edits: all put back, nothing left to share", mod.evaluate(STATE, "Evening") == shared and mod.evaluate("!unpubGet().Tenor || !unpubGet().Tenor.some(x => x.name === 'Evening')") and "nothing new to share" in status(mod),
              str([mod.evaluate(STATE, "Evening"), shared, mod.evaluate("$('#unpubNote').textContent")]))

        # ---------- an approver ----------
        app = phone(**{"pc-appkey": "approve-test", "pc-shared": "[]"})
        app.evaluate("""async () => { for (const s of await libList()) { s.base = { updated: 1, contour: new Float32Array(s.contour.slice(0)), lyrics: s.lyrics.map(l => ({ ...l })) };
            await libPutRaw(s); } }""")  # as if it came from a share link
        before = app.evaluate(STATE, "Evening")
        send(app, "Evening", "third0000001", notes=[[250, 350, 2], [650, 750, 1]])
        report("report000002")
        app.evaluate("apFetch(true)")
        check("approver: the button counts both", app.inner_text("#sugBtn") == "To approve (2)", app.inner_text("#sugBtn"))
        click(app, "#sugBtn")
        tap(app, "Send to moderator")
        app.wait_for_function("/Passed on/.test($('#status').textContent)", timeout=8000)
        app.wait_for_timeout(600)
        check("approver: a report is passed on", [r["status"] for r in waiting()["reports"]] == ["forwarded"])
        tap(app, "Check")
        app.wait_for_selector("#sugBar:not([hidden])")
        app.wait_for_timeout(300)
        check("approver: the bar says Approve", app.inner_text("#sgAcc") == "Approve" and info(app).startswith("Approving: suggestion from"))
        click(app, "#sgAcc")
        app.wait_for_timeout(400)
        check("approver: someone else's change is not offered as your own edit", app.evaluate("$('#edSuggest').hidden && $('#edDiscard').hidden"))
        click(app, "#sgRej", "#sgDone")
        check("approver: the summary", "1 approved, 1 declined" in dialog(app), dialog(app))
        tap(app, "Send to the moderator")
        settle(app)
        check("approver: the decisions arrive", [x["decisions"] for x in waiting()["list"]] == [{"notes": ["acc", "rej"], "lyrics": []}], str(waiting()["list"])[:300])
        check("approver: the own copy stays as it was", app.evaluate(STATE, "Evening") == before and app.evaluate(LIVE) == before)

        mod.evaluate("sugFetchInbox(true)")
        click(mod, "#sugBtn")
        check("the moderator sees what was approved", "1 of 2 changes approved" in dialog(mod) and "passed on by an approver" in dialog(mod))
        tap(mod, "Apply all approved")
        mod.wait_for_timeout(300)
        tap(mod, "Apply all")
        mod.wait_for_function("/handled/.test($('#status').textContent)", timeout=10000)
        settle(mod)
        check("Apply all approved: only the approved change goes in", mod.evaluate(STATE, "Evening")[0] == [57, 60, 59, 60], str(mod.evaluate(STATE, "Evening")))
        check("and the inbox is told", world.get(action="status", ids="third0000001")["status"]["third0000001"] == "partly")

        # ---------- accepted, but not kept ----------
        send(mod, "Evening", "full00000001", notes=[[450, 550, 1]])
        mod.evaluate("sugFetchInbox(true)")
        before = mod.evaluate(STATE, "Evening")
        click(mod, "#sugBtn")
        revs.nth(0).click()
        mod.wait_for_selector("#sugBar:not([hidden])")
        mod.wait_for_timeout(300)
        click(mod, "#sgAcc", "#sgDone")
        mod.evaluate(NO_ROOM)
        tap(mod, "Confirm and save")
        mod.wait_for_function("$('#dlgTitle').textContent === 'The changes could not be saved' && !$('#dlgView').hidden", timeout=8000)
        tap(mod, "Go on without saving")
        settle(mod)
        check("Go on without saving: says that it is not saved", status(mod).startswith("Not saved") and mod.evaluate(STATE, "Evening") == before, status(mod))
        mod.evaluate(ROOM)
        open_song(mod, "Evening")

        # ---------- another song during a review ----------
        send(mod, "Morning", "fourth000001", notes=[[250, 350, 2]])
        mod.evaluate("sugFetchInbox(true)")
        morning, evening = mod.evaluate(STATE, "Morning"), mod.evaluate(STATE, "Evening")
        click(mod, "#sugBtn")
        revs.nth(0).click()
        mod.wait_for_selector("#sugBar:not([hidden])")
        mod.wait_for_timeout(300)
        click(mod, "#sgAcc")
        check("another song cannot be opened during a review", open_song(mod, "Evening") is False and mod.inner_text("#songName") == "Morning"
              and "Finish or Cancel" in status(mod), mod.inner_text("#songName") + ": " + status(mod))
        mod.evaluate("void openWarmup()")
        mod.wait_for_timeout(1500)
        check("nor the warm-up", mod.inner_text("#songName") == "Morning", mod.inner_text("#songName"))
        mod.evaluate("$('#editBtn').click()")
        mod.wait_for_timeout(300)
        check("Done editing does not end a review", dialog(mod) == "" and mod.evaluate("S.editMode && !!S.sug"), dialog(mod))
        mod.set_input_files("#restFile", {"name": "Tenor.zip", "mimeType": "application/zip", "buffer": b"PK"})
        mod.wait_for_timeout(300)
        check("nor can the library be restored", dialog(mod) == "" and "Finish or Cancel" in status(mod), dialog(mod))
        if dialog(mod):
            tap(mod, "Cancel")
        click(mod, "#sgStop")
        tap(mod, "Cancel review")
        mod.wait_for_timeout(900)
        check("after Cancel both songs are as before", [mod.evaluate(STATE, n) for n in ("Morning", "Evening")] == [morning, evening] and mod.evaluate(LIVE) == morning,
              str(mod.evaluate(LIVE)))
        check("after the review songs open again", open_song(mod, "Evening") is True)

        check("the app contacted no other sites", not world.strangers, str(world.strangers))
        check("no page errors", not errors, str(errors))
        browser.close()
    world.node.stdin.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
