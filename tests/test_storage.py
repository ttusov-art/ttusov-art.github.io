"""The song library: saving, listing, order, quick double saves, old formats, deleting everything. Made-up data only.

Run from the repository folder:  python3 tests/test_storage.py   (needs: pip install playwright)
The library holds everyone's songs, so these checks must pass before any change to js/storage.js is published.
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

ADD = """async (names) => { const ids = []; for (const [k, name] of names.entries()) ids.push(await libPut({
    name, part: 'Tenor', created: 1000 + k, dur: 10 + k, sr: 24000, hop: 0.01, t0: 0,
    pcm: new Int16Array([1, 2, 3, k]).buffer, contour: new Float32Array([60, 61, k]).buffer, lyrics: [], backs: [] })); return ids; }"""
NAMES = "libMeta().then(l => sortSongs(l.slice()).map(x => x.name))"


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://localhost:{srv.server_port}/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base)
        ready(page)

        check("a new device has no songs", page.evaluate("libList().then(l => l.length)") == 0)
        ids = page.evaluate(ADD, ["One", "Two", "Three"])
        check("every song gets its own number", len(set(ids)) == 3 and all(ids), str(ids))
        song = page.evaluate("async (id) => { const s = await libGet(id); return [s.name, [...new Int16Array(s.pcm)], !!s.uid, s.updated > 0]; }", ids[1])
        check("a song comes back as it was saved", song == ["Two", [1, 2, 3, 1], True, True], str(song))
        check("new songs come first in the list", page.evaluate(NAMES) == ["Three", "Two", "One"], str(page.evaluate(NAMES)))
        light = page.evaluate("libListLight().then(l => l.map(x => [x.name, x.pcm.byteLength, x.contour === undefined]).sort())")
        check("the light list has sizes, but no audio", light == [["One", 8, True], ["Three", 8, True], ["Two", 8, True]], str(light))

        # order
        page.evaluate("libListLight().then(l => saveSongOrder(['Two', 'Three', 'One'].map(n => l.find(x => x.name === n))))")
        check("your own order is kept", page.evaluate(NAMES) == ["Two", "Three", "One"], str(page.evaluate(NAMES)))
        check("ordering keeps the audio", page.evaluate("async (id) => (await libGet(id)).pcm.byteLength", ids[0]) == 8)

        # two quick saves to one song
        page.evaluate("(id) => Promise.all([libUpdate(id, { lyrics: [{ t: 1, text: 'la' }] }), libUpdate(id, { beat: { bpm: 90 } }), libUpdate(id, { name: 'One!' })])", ids[0])
        both = page.evaluate("async (id) => { const s = await libGet(id); return [s.lyrics.length, s.beat.bpm, s.name]; }", ids[0])
        check("quick saves do not overwrite each other", both == [1, 90, "One!"], str(both))
        check("a new name shows in the list at once", "One!" in page.evaluate(NAMES))
        check("saving a song that is gone does nothing", page.evaluate("libUpdate(999, { name: 'x' }).then(() => libList()).then(l => l.length)") == 3)

        # backing tracks, also the old format with one backing
        page.evaluate("async (id) => { const s = await libGet(id); delete s.backs; s.backBlob = new Blob(['old']); s.backName = 'Old backing'; await libPutRaw(s); }", ids[2])
        check("the old format with one backing still reads", page.evaluate("async (id) => backsOf(await libGet(id)).map(b => b.name)", ids[2]) == ["Old backing"])
        got = page.evaluate("""async (id) => { await libAddBacking(id, 'New', new Blob(['12345']), false); const r = await libAddBacking(id, 'New', new Blob(['1234567']), false);
            const s = await libGet(id); return [r.sel, s.backs.map(b => [b.name, b.blob.size]), 'backBlob' in s]; }""", ids[2])
        check("a backing with the same name is replaced, others stay", got == [1, [["Old backing", 3], ["New", 7]], False], str(got))

        # two things saved in one song at the same moment (found 17/12/2026: the copy of what the choir has got lost)
        got = page.evaluate("""async (id) => { const s = await libGet(id); s.contour = new Float32Array(500).fill(60).buffer; s.part = S.part; await libPutRaw(s);
            let busy = true, n = 0; const file = backupLibrary('Tenor.zip').then(() => { busy = false; });
            while (busy) await libUpdate(id, { beat: { bpm: 60 + ++n } }, { quiet: true });
            await file; const r = await libGet(id); return [!!r.pub, r.beat.bpm === 60 + n, n > 2]; }""", ids[0])
        check("making the share file while something else is saved loses nothing", got == [True, True, True], str(got))
        got = page.evaluate("""async ([id, other]) => { const b = { name: 'B', blob: new Blob(['x']), sep: false };
            await Promise.all([libUpdate(id, { lyrics: [{ t: 2, text: 'both' }] }), libAddBacking(id, 'B', b.blob, false), libUpdate(id, { view: { lo: 40, hi: 60 } })]);
            const l = await libListLight(), s = await libGet(id); const a = [s.lyrics[0].text, backsOf(s).some(x => x.name === 'B'), s.view.lo];
            const order = ['One!', 'Two', 'Three'].map(x => l.find(y => y.name === x));
            await Promise.all([saveSongOrder(order), libUpdate(id, { beat: { bpm: 99 } }), libUpdate(other, { beat: { bpm: 98 } })]);
            const r = await libGet(id), o = await libGet(other); return [...a, r.ord, r.beat.bpm, o.beat.bpm]; }""", [ids[0], ids[2]])
        check("backings, order and edits at the same moment all stay", got == ["both", True, 40, 0, 99, 98], str(got))
        page.evaluate("libListLight().then(l => saveSongOrder(['Two', 'Three', 'One!'].map(n => l.find(x => x.name === n))))")

        # close and open the app
        page.reload()
        ready(page)
        check("after opening again: same songs, same order", page.evaluate(NAMES) == ["Two", "Three", "One!"], str(page.evaluate(NAMES)))
        # the quick list in localStorage can be out of step with the library (e.g. changed in another tab)
        page.evaluate("""localStorage.setItem('pc-libmeta2', JSON.stringify([{ id: 77, name: 'Ghost', part: 'Tenor' }]))""")
        page.reload()
        ready(page)
        page.wait_for_timeout(1200)
        check("a wrong quick list repairs itself", page.evaluate(NAMES) == ["Two", "Three", "One!"], str(page.evaluate(NAMES)))
        check("and the song menu shows the right songs", "Ghost" not in page.evaluate("document.body.textContent"))

        page.evaluate("(id) => libDel(id)", ids[1])
        check("a deleted song is gone from library and list", page.evaluate(NAMES) == ["Three", "One!"] and page.evaluate("(id) => libGet(id).then(s => s === undefined)", ids[1]))

        # remove everything (its questions, then a clean app)
        page.evaluate("document.querySelector('#wipeBtn').click()")
        page.get_by_role("button", name="Remove everything").click()
        page.get_by_role("button", name="Yes, delete it all").click()
        page.wait_for_timeout(1500)
        page.wait_for_load_state()
        ready(page)
        check("Remove all data: no songs, no list, app starts clean", page.evaluate("libList().then(l => l.length)") == 0 and page.evaluate(NAMES) == [])
        check("and new songs can be added again", len(page.evaluate(ADD, ["Fresh"])) == 1 and page.evaluate(NAMES) == ["Fresh"])
        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
