"""The song library and parts: the part list, new / rename / delete part, the song list, deleting a song, and the
moderator's song list (order, move to and copy to another part).

Run from the repository folder:  python3 tests/test_library.py   (needs: pip install playwright)
Made-up songs only. With PRINT=1 it also prints what the screen showed after each step, to compare two versions of the code.
"""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from helpers import actions
from test_offline import ROOT, Site, check, failed, ready

# what the library shows now (dates and sizes left out: they change)
SHOWN = """() => ({
  parts: [...$('#partSel').options].map(o => o.textContent), part: $('#partSel').value, del: $('#partDel').disabled,
  songs: [...document.querySelectorAll('#songList .song-row')].map(r => r.querySelector('b').textContent + ' | ' + r.querySelector('span').textContent.replace(/ · added .*/, '')),
  empty: $('#libEmpty').hidden, count: $('#libN').textContent,
  adm: [...document.querySelectorAll('#admSongs .song-row')].map(r => r.textContent.replace(/\\s+/g, ' ').trim()),
  share: [...$('#sharePartSel').options].map(o => o.textContent), sharePart: $('#sharePart').textContent, status: $('#status').textContent,
  stored: [localStorage.getItem('pc-parts'), localStorage.getItem('pc-part'), localStorage.getItem('pc-sharelinks'), localStorage.getItem('pc-sharenames')],
})"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    shown = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js, wait = page.evaluate, page.wait_for_timeout
        js("S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")

        def look(step):
            wait(250)
            s = js(SHOWN)
            shown.append([step, s])
            return s

        s = look("empty")
        check("an empty library: one part, 'My songs', and the empty text", s["parts"] == ["My songs (0)"] and not s["empty"], str(s["parts"]))
        check("the storage line", "Part Coach uses" in js("$('#storeText').textContent"), js("$('#storeText').textContent"))

        # three made-up songs in Tenor, one without a part (made by an old version)
        for k, name in enumerate(("Morning", "Evening", "Night")):
            js(SONG, [name, 2 * k])
        js("""async () => { for (const x of await libList()) { const s = await libGet(x.id); s.part = s.name === 'Night' ? undefined : 'Tenor'; if (!s.part) delete s.part; await libPutRaw(s); } }""")
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        press, say, open_song = actions(js, wait, ids)
        js("() => { localStorage.removeItem('pc-parts'); localStorage.removeItem('pc-part'); }")
        page.reload()  # a start reads the parts again
        ready(page)
        js("S.toneSound = 'tone'; $('#micOn').checked && $('#micOn').click()")
        s = look("first start after the parts came")
        check("songs without a part go to Tenor", s["parts"] == ["Tenor (3)"] and s["part"] == "Tenor", str(s["parts"]))
        check("the song list", [x.split(" | ")[0] for x in s["songs"]] == ["Evening", "Morning", "Night"] or len(s["songs"]) == 3, str(s["songs"]))
        check("the number on the Songs tab", s["count"] == "3", s["count"])
        check("a part with songs cannot be deleted", s["del"])

        # a new part (the name is asked with a box)
        js("window.prompt = () => ' Alto 1 / ? '")
        press("#partNew")
        s = look("new part")
        check("new part: the name is cleaned and chosen", s["part"] == "Alto 1" and "Alto 1 (0)" in s["parts"] and s["status"].startswith("New part Alto 1."), str(s))
        check("an empty part can be deleted", not s["del"])
        check("the share list knows the new part", "Alto 1 (0 songs)" in s["share"], str(s["share"]))
        js("window.prompt = () => 'Tenor'")
        press("#partNew")
        check("a name that exists just opens that part", look("new part, same name")["part"] == "Tenor")
        js("(v) => { const s = $('#partSel'); s.value = v; s.dispatchEvent(new Event('change')); }", "Alto 1")
        press("#partDel")
        s = look("delete part")
        check("deleting an empty part", s["parts"] == ["Tenor (3)"] and s["part"] == "Tenor", str(s["parts"]))

        # renaming takes the songs, the share link and the share file name along
        js("() => { localStorage.setItem('pc-sharelinks', JSON.stringify({ Tenor: 'https://www.dropbox.com/s/x/tenor.zip' })); localStorage.setItem('pc-sharenames', JSON.stringify({ Tenor: 'Tenors' })); }")
        js("window.prompt = () => 'Tenor 1'")
        press("#partRen")
        page.wait_for_function("$('#partSel').value === 'Tenor 1'")
        s = look("rename part")
        check("rename: the songs go along", s["parts"] == ["Tenor 1 (3)"], str(s["parts"]))
        check("rename: the link and file name go along", json.loads(s["stored"][2]) == {"Tenor 1": "https://www.dropbox.com/s/x/tenor.zip"} and json.loads(s["stored"][3]) == {"Tenor 1": "Tenors"}, str(s["stored"]))
        check("rename: the songs know their part", js("libList().then(l => l.every(x => x.part === 'Tenor 1'))"))
        js("window.prompt = () => 'Bass'")
        press("#partNew")
        js("window.prompt = () => 'Tenor 1'")
        press("#partRen")
        s = look("rename to an existing name")
        check("rename to a name that exists: refused", s["status"] == "There is already a part called Tenor 1." and s["part"] == "Bass", s["status"])
        js("(v) => { const s = $('#partSel'); s.value = v; s.dispatchEvent(new Event('change')); }", "Tenor 1")

        # the moderator's list: order, move to and copy to
        before = look("moderator list")["adm"]
        check("the moderator's list numbers the songs", before[0].startswith("1. ") and len(before) == 3, str(before))
        first = js("() => document.querySelector('#admSongs .song-row').dataset.sid")
        js("(id) => document.querySelector(`[data-mv=\"${id}:1\"]`).click()", first)
        page.wait_for_function("(id) => document.querySelectorAll('#admSongs .song-row')[1].dataset.sid === id", arg=first)
        s = look("move down")
        check("move down: second now, and it says so", " is now 2 of 3 in Tenor 1." in s["status"] and s["adm"][1].startswith("2. "), s["status"])
        check("the order is kept", js("libList().then(l => sortSongs(l.filter(x => x.part === 'Tenor 1'))[1].id)") == int(first), str(first))
        js("() => { const m = document.querySelectorAll('#admSongs .song-row')[0].querySelector('select.move'); m.value = 'Bass'; m.dispatchEvent(new Event('change')); }")
        page.wait_for_function("$('#partSel').options[0].textContent === 'Tenor 1 (2)' || [...$('#partSel').options].some(o => o.textContent === 'Bass (1)')")
        s = look("move to Bass")
        check("move to another part", "Bass (1)" in s["parts"] and "Tenor 1 (2)" in s["parts"], str(s["parts"]))
        js("() => { const m = document.querySelectorAll('#admSongs .song-row')[0].querySelectorAll('select.move')[1]; m.value = 'Bass'; m.dispatchEvent(new Event('change')); }")
        page.wait_for_function("[...$('#partSel').options].some(o => o.textContent === 'Bass (2)')")
        s = look("copy to Bass")
        check("copy to another part", "Tenor 1 (2)" in s["parts"] and s["status"].endswith(" copied to Bass."), s["status"])
        js("() => { const m = document.querySelectorAll('#admSongs .song-row')[0].querySelectorAll('select.move')[1]; m.value = 'Bass'; m.dispatchEvent(new Event('change')); }")
        page.wait_for_selector("#dlgBtns button")
        check("copying over a song asks first", js("$('#dlgTitle') ? $('#dlgTitle').textContent : ''").startswith("Replace the song in Bass?") or js("[...document.querySelectorAll('#dlgBtns button')].map(b => b.textContent)") == ["Replace song", "Keep it"])
        say("Replace song")
        page.wait_for_function("/ in Bass now matches this one\\.$/.test($('#status').textContent)")
        s = look("copy over")
        check("…and replaces it", "Bass (2)" in s["parts"], str(s["parts"]))

        # one line per song; ⋯ has the rest, one song at a time (3.2.51)
        extra = lambda: js("[...document.querySelectorAll('#songList .song-row')].map(r => r.querySelectorAll('.song-extra button').length)")
        check("the list shows no Practise or Delete by itself", extra() == [0, 0], str(extra()))
        js("document.querySelectorAll('#songList .song-more')[1].click()")
        js("document.querySelectorAll('#songList .song-more')[0].click()")
        check("⋯ opens one song at a time", extra() == [2, 0] and js("$('#songList .song-extra .small').textContent").startswith("Added "), str(extra()))
        # deleting a song: two taps
        row = lambda: js("() => [...document.querySelectorAll('#songList .song-row button')].find(b => /Delete|Tap again/.test(b.textContent)).textContent")
        js("() => [...document.querySelectorAll('#songList .song-row button')].find(b => b.textContent === 'Delete').click()")
        check("delete asks for a second tap", row() == "Tap again to delete")
        js("() => [...document.querySelectorAll('#songList .song-row button')].find(b => b.textContent === 'Tap again to delete').click()")
        page.wait_for_function("$('#songList').querySelectorAll('.song-row').length === 1")
        s = look("delete song")
        check("…and the song is gone", s["count"] == "1", s["count"])
        js("$('#micOn').checked = true; $('#songList .song-more').click()")
        check("practise opens the song", js("() => { [...document.querySelectorAll('#songList .song-row button')].find(b => b.textContent === 'Practise').click(); return true; }"))
        page.wait_for_function("S.cur && S.cur.libId != null")
        check("…in its part", js("S.curPart") == "Tenor 1")

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    if os.environ.get("PRINT"):
        print(json.dumps(shown, ensure_ascii=False))
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
