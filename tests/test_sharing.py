"""Sharing songs and suggestions, from phone to phone: the moderator, a member and an approver.

Run from the repository folder:  python3 tests/test_sharing.py   (needs: pip install playwright, and Node)
The inbox is the real suggestions-inbox.gs with a pretend spreadsheet (fake_inbox.mjs); Dropbox is pretended too.
Nothing here ever reaches the real inbox or Dropbox. Made-up data only.
"""
import functools
import json
import subprocess
import tempfile
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

INBOX_URL = "https://script.google.com/macros/s/TEST/exec"
DROPBOX = "https://www.dropbox.com/scl/fi/test/Tenor.zip?rlkey=abc&dl=0"


class World:
    """The pretend internet all phones share."""
    def __init__(self):
        self.node = subprocess.Popen(["node", str(ROOT / "tests/fake_inbox.mjs")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.zip = b""
        self.inbox_up = True
        self.ranges = True
        self.links_up = True
        self.strangers = []

    def ask(self, request):
        self.node.stdin.write(json.dumps(request) + "\n")
        self.node.stdin.flush()
        return self.node.stdout.readline()

    def get(self, **params):
        return json.loads(self.ask({"get": params}))

    def route(self, route):
        req, url = route.request, urlsplit(route.request.url)
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Expose-Headers": "*"}
        if url.hostname == "localhost" and url.path == "/links.json" and not self.links_up:
            route.abort()
        elif url.hostname == "localhost" and url.path == "/links.json":
            route.fulfill(json={"tenor": {"part": "Tenor", "url": DROPBOX}, "_suggest": INBOX_URL})
        elif url.hostname == "localhost":
            route.continue_()
        elif req.url.startswith(INBOX_URL):
            if not self.inbox_up:
                route.abort()
                return
            answer = self.ask({"post": req.post_data} if req.method == "POST" else {"get": dict(parse_qsl(url.query))})
            route.fulfill(body=answer, content_type="application/json", headers=cors)
        elif url.hostname == "dl.dropboxusercontent.com":
            rng = req.headers.get("range")
            if req.method == "OPTIONS":
                route.fulfill(status=204, headers=cors)
            elif rng and self.ranges:
                a, b = rng.removeprefix("bytes=").split("-")
                part = self.zip[int(a):int(b) + 1]
                route.fulfill(status=206, body=part, headers={**cors, "Content-Length": str(len(part))})
            else:
                route.fulfill(body=b"" if req.method == "HEAD" else self.zip, headers={**cors, "Content-Length": str(len(self.zip))})
        else:
            self.strangers.append(req.url)
            route.abort()


SONG = """async ([name, k]) => { const n = 1000, c = new Float32Array(n).fill(NaN);
  for (let i = 100; i < 900; i++) c[i] = 55 + k + Math.floor(i / 200);
  await libPut({ name, part: 'Tenor', created: 1000 + k, dur: 10, sr: 24000, hop: 0.01, t0: 0, pcm: new Int16Array(240000).map((_, i) => 3000 * Math.sin(i / 20)).buffer,
    contour: c.buffer, lyrics: [{ t: 1, text: 'la la' }, { t: 4, text: 'lu lu' }], backs: [] }); }"""
# the pitch at some places of a song in the library, and its lyrics
STATE = """async (name) => { const s = (await libList()).find(x => x.name === name); const c = new Float32Array(s.contour);
  return [[150, 300, 500, 700].map(i => c[i]), s.lyrics.map(l => [l.t, l.text])]; }"""


def main():
    world = World()
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []

        def phone(query="", **storage):
            ctx = browser.new_context(viewport={"width": 1000, "height": 900}, accept_downloads=True, service_workers="block")
            ctx.route("**/*", world.route)
            ctx.add_init_script("if (!localStorage.getItem('t-init')) { localStorage.setItem('t-init', '1'); localStorage.setItem('pc-installtip', '0'); localStorage.setItem('pc-usage', '0');"
                                + "".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(v)});" for k, v in storage.items()) + " }")
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(base + query)
            ready(page)
            return page

        def status(page):
            return page.inner_text("#status")

        def tap(page, name):
            page.get_by_role("button", name=name, exact=True).first.click()

        def settle(page):
            page.wait_for_function("$('#busyView').hidden", timeout=15000)
            page.wait_for_timeout(400)

        def open_song(page, name):
            page.evaluate("async (name) => { const s = (await libMeta()).find(x => x.name === name); await openLibSong(s.id); }", name)
            page.wait_for_timeout(300)

        def edit(page, a, b, semitones):
            """Moves the notes between two samples, like the editor does."""
            page.evaluate("([a, b, d]) => { for (let i = a; i < b; i++) S.tM[i] += d; targetEdited(); }", [a, b, semitones])
            page.wait_for_timeout(500)

        def suggest(page):
            page.evaluate("void suggestCurrent()")
            tap(page, "Send to the moderator")
            settle(page)

        def share(page):
            with page.expect_download() as d:
                page.evaluate("S.part = 'Tenor'; void backupLibrary('Tenor.zip')")
            path = Path(tempfile.mkdtemp()) / "Tenor.zip"
            d.value.save_as(path)
            world.zip = path.read_bytes()
            page.wait_for_timeout(300)

        # ---------- the moderator shares two songs ----------
        mod = phone(**{"pc-sugurl": INBOX_URL, "pc-sugkey": "review-test"})
        mod.evaluate(SONG, ["Morning", 1])
        mod.evaluate(SONG, ["Evening", 2])
        share(mod)
        check("the moderator made a share file", world.zip[:2] == b"PK")

        # ---------- a member opens the short link ----------
        mem = phone("?tenor")
        mem.wait_for_function("/2 songs? shared with you/.test($('#linkIntro').textContent)", timeout=15000)
        check("the short link offers the songs", "Tenor" in mem.inner_text("#linkIntro"))
        tap(mem, "Add these songs")
        mem.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        mem.locator("#dlgBtns button.primary").click()
        mem.wait_for_function("libMeta().then(l => l.length === 2) && /Downloaded/.test($('#linkText').textContent)", timeout=30000)
        check("the songs arrive exactly as shared", mem.evaluate(STATE, "Morning") == mod.evaluate(STATE, "Morning"))
        check("the link is remembered", mem.evaluate("getShared().map(x => [x.part, x.slug])") == [["Tenor", "tenor"]])
        mem.evaluate("checkShared(true)")
        check("nothing new: everything is up to date", "up to date" in status(mem), status(mem))

        # ---------- the member suggests a note and a lyric time ----------
        open_song(mem, "Morning")
        edit(mem, 250, 350, 2)
        mem.evaluate("S.lyrics[1].t = 4.5; lyrChanged()")
        mem.wait_for_timeout(500)
        check("the editor counts the edits", "(2)" in mem.evaluate("$('#edSuggest').textContent"), mem.evaluate("$('#edSuggest').textContent"))
        suggest(mem)
        row = world.get(action="list", key="review-test")["list"]
        check("the inbox gets one anonymous suggestion", len(row) == 1 and row[0]["songName"] == "Morning" and len(row[0]["notes"]) == 1
              and row[0]["lyrics"][0]["t"] == 4.5 and not any("name" == k for k in row[0]), str(row)[:300])
        check("sent edits are not offered again", mem.evaluate("$('#edSuggest').hidden"))
        check("the status says it was sent", mem.evaluate("sugList()[0].status") == "sent")

        # ---------- the moderator reviews: accepts the note, declines the lyric ----------
        mod.evaluate("sugFetchInbox(true)")
        check("the moderator sees it", "(1)" in mod.inner_text("#sugBtn"), mod.inner_text("#sugBtn"))
        mod.locator("#sugBtn").click()
        tap(mod, "Review")
        mod.wait_for_selector("#sugBar:not([hidden])")
        mod.wait_for_timeout(300)
        for _ in range(2):
            mod.locator("#sgAcc" if "Notes" in mod.inner_text("#sgInfo") else "#sgRej").click()
            mod.wait_for_timeout(200)
        mod.locator("#sgDone").click()
        tap(mod, "Confirm and save")
        settle(mod)
        got = mod.evaluate(STATE, "Morning")
        check("accepted: the note is in the moderator's song, the lyric is not", got == [[56, 59, 58, 59], [[1, "la la"], [4, "lu lu"]]], str(got))
        check("the inbox is empty again", world.get(action="list", key="review-test")["list"] == [])

        # ---------- the update reaches the member ----------
        mem.evaluate("pollSugStatus()")
        check("the member sees: partly used", mem.evaluate("sugList()[0].status") == "partly")
        share(mod)
        mem.evaluate("checkShared(true)")
        check("an update is offered", mem.locator("#updBtn").is_visible() and "1 changed song" in status(mem), status(mem))
        mem.locator("#updBtn").click()
        mem.wait_for_function("/Update finished|Could not/.test($('#status').textContent)", timeout=20000)
        mem.wait_for_timeout(500)
        check("after the update the member has the moderator's version", mem.evaluate(STATE, "Morning") == got, status(mem))
        check("the suggestion counts as published", mem.evaluate("sugList()[0].pub") is True)

        # ---------- declined: the member's copy goes back ----------
        before = mem.evaluate(STATE, "Evening")
        open_song(mem, "Evening")
        edit(mem, 450, 550, -1)
        suggest(mem)
        mod.evaluate("sugFetchInbox(true)")
        mod.locator("#sugBtn").click()
        tap(mod, "Decline")
        mod.wait_for_timeout(600)
        tap(mod, "Close")
        mem.evaluate("pollSugStatus()")
        mem.wait_for_timeout(500)
        check("declined: the member's copy is back to the shared version", mem.evaluate(STATE, "Evening") == before and mem.evaluate("sugList()[0].status") == "rejected")

        # ---------- no connection: suggestions wait ----------
        world.inbox_up = False
        edit(mem, 450, 550, 1)
        suggest(mem)
        check("without internet the suggestion waits", mem.evaluate("[sugQueue().length, sugList()[0].status]") == [1, "queued"], status(mem))
        world.inbox_up = True
        # a second suggestion is made while the first one is still on its way
        mem.evaluate("""async () => { const first = flushSugQueue();
            const q = sugQueue(); q.push({ url: sugUrl(), body: { action: 'suggest', id: 'secondsuggest1', part: 'Tenor', songUid: 'u', songName: 'Second', notes: [], lyrics: [{ k: 'add', text: 'x', t: 1 }] } }); sugQueueSave(q);
            const l = sugList(); l.unshift({ id: 'secondsuggest1', uid: 'u', song: 'Second', at: 1, status: 'queued' }); sugListSave(l);
            await first; }""")
        check("a suggestion made while others are being sent is not lost", mem.evaluate("sugQueue().length") == 1 and mem.evaluate("sugList()[0].id") == "secondsuggest1",
              str(mem.evaluate("[sugQueue().length, sugList()[0].id]")))
        mem.evaluate("flushSugQueue()")
        sent = [x["songName"] for x in world.get(action="list", key="review-test")["list"]]
        check("back online: everything goes out, once", "Evening" in sent and len(sent) == len(set(sent)) and mem.evaluate("sugQueue().length") == 0, str(sent))

        # ---------- becoming an approver ----------
        app = phone("?tenor")
        app.wait_for_function("/shared with you/.test($('#linkIntro').textContent)", timeout=15000)
        tap(app, "Add these songs")
        app.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        app.locator("#dlgBtns button.primary").click()
        app.wait_for_function("/Downloaded/.test($('#linkText').textContent)", timeout=30000)
        app.wait_for_timeout(800)
        app.evaluate("$('#reqName').value = 'Test Person'; $('#reqPart').innerHTML = '<option>Tenor</option>'; void reqSend()")
        app.wait_for_function("localStorage.getItem('pc-apreq')", timeout=10000)
        settle(app)
        mod.evaluate("reqFetch()")
        check("the moderator sees the request", "Test Person" in mod.evaluate("$('#reqList').textContent"))
        mod.evaluate("$('#reqList button.primary').click()")
        settle(mod)
        app.evaluate("reqPoll()")
        check("after a yes the approver key arrives", app.evaluate("appKey()") == "approve-test" and "now an approver" in app.inner_text("#dlgView"))
        app.keyboard.press("Escape")
        app.evaluate("apFetch(true)")
        check("the approver gets the member's suggestion", "Evening" in app.evaluate("S.apInbox.map(x => x.songName)"), str(app.evaluate("S.apInbox.map(x => x.songName)")))
        mem.evaluate("localStorage.setItem('pc-appkey', 'approve-test')")
        mem.evaluate("apFetch(true)")
        check("nobody can approve their own suggestion", "Evening" not in mem.evaluate("S.apInbox.map(x => x.songName)"))
        mem.evaluate("localStorage.removeItem('pc-appkey')")
        app.evaluate("""async () => { const it = S.apInbox.find(x => x.songName === 'Evening'); await apSend(it, { notes: it.notes.map(() => 'acc'), lyrics: [] }); }""")
        mod.evaluate("sugFetchInbox(true)")
        mod.evaluate("void applyApproved()")
        tap(mod, "Apply all")
        settle(mod)
        mod.wait_for_timeout(800)
        check("Apply all approved puts it into the song", mod.evaluate(STATE, "Evening")[0][2] == before[0][2] + 1, str(mod.evaluate(STATE, "Evening")))

        # ---------- "sounds off" and the usage count ----------
        if mem.locator("#dlgView").is_visible():
            mem.keyboard.press("Escape")
        open_song(mem, "Morning")
        mem.evaluate("S.pos = 5; void reportSpot()")
        tap(mem, "Send")
        settle(mem)
        rep = world.get(action="list", key="review-test")["reports"]
        check("a 'sounds off' report arrives", len(rep) == 1 and [rep[0]["songName"], rep[0]["a"], rep[0]["b"]] == ["Morning", 1, 7], str(rep))
        mem.evaluate("usageHello()")
        check("without a yes nothing is counted", world.get(action="usage", key="review-test")["phonesAll"] == 0)
        mem.evaluate("localStorage.setItem('pc-usage', '1')")
        mem.evaluate("usageHello()")
        check("after a yes the phone is counted once", world.get(action="usage", key="review-test")["phonesAll"] == 1)

        # ---------- links ----------
        bad = {}
        for link in ("no link", "https://drive.google.com/file/d/1", "https://www.dropbox.com/scl/fo/abc"):
            mem.evaluate("(u) => addFromLink({ url: u })", link)
            bad[link] = status(mem)
        check("wrong links are refused with a reason", "does not look like a link" in bad["no link"] and "Google Drive" in bad["https://drive.google.com/file/d/1"]
              and "folder" in bad["https://www.dropbox.com/scl/fo/abc"], str(bad))
        world.ranges = False
        whole = phone()
        whole.evaluate("(u) => { void addFromLink({ url: u, part: 'Tenor' }); }", DROPBOX)
        whole.wait_for_selector("#dlgView:not([hidden])", timeout=15000)
        whole.locator("#dlgBtns button.primary").click()
        whole.wait_for_function("/Update finished|Could not/.test($('#status').textContent)", timeout=20000)
        check("also works when only whole downloads are possible", whole.evaluate("libList().then(l => l.length)") == 2, status(whole))

        check("the app contacted no other sites", not world.strangers, str(world.strangers))
        check("no page errors", not errors, str(errors))
        browser.close()
    world.node.stdin.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
