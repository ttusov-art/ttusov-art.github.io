"""Opening a song from the library and its backings: the "Loading…" signs, what is ready afterwards, choosing,
saving and deleting a backing, a song without backings, a song that is missing, and opening the last song again.

Run from the repository folder:  python3 tests/test_open_song.py   (needs: pip install playwright)
Made-up songs only. With PRINT=1 it also prints what the screen showed after each step, to compare two versions of the code.
"""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_beat import SONG
from test_offline import ROOT, Site, check, failed, ready

# two short made-up backings (a quiet tone each), stored with the song "Morning"; "Band" claims to be mp3
BACKINGS = """async (id) => { const { wavBytes } = await import('/js/lib/wav.js');
  const tone = (f) => { const x = new Float32Array(24000); for (let i = 0; i < x.length; i++) x[i] = 0.2 * Math.sin(i * f / 24000 * 2 * Math.PI); return x; };
  const s = await libGet(id);
  s.backs = [{ name: 'Piano.wav', blob: new Blob([wavBytes(tone(220), 24000)]), sep: false },
             { name: 'Band', blob: new Blob([wavBytes(tone(330), 24000)], { type: 'audio/mpeg' }), sep: true }];
  s.backSel = 1; await libPutRaw(s); }"""

# what the screen and the app hold now
SHOWN = """() => ({
  status: $('#status').textContent, backName: $('#backName').textContent, backClear: $('#backClear').hidden,
  pick: $('#backPick').hidden, options: [...$('#backSel').options].map(o => o.value + ' ' + o.textContent + (o.selected ? ' *' : '')),
  sel: S.curBackSel, backs: S.curBacks.map(b => b.name), backLen: S.backBuf ? S.backBuf.length : null, guideLen: S.guideBuf ? S.guideBuf.length : null,
  cur: S.cur, part: S.curPart, lyrics: S.lyrics.map(l => [l.t, l.text]), tT: S.tT ? S.tT.length : null, view: S.view,
  addLib: $('#addLib').hidden, loading: $('#laneLoading').hidden, pickBtn: $('#guidePick').textContent.trim(), pickOff: $('#guidePick').disabled,
  last: localStorage.getItem('pc-last'), del: $('#backDel').textContent,
})"""

# every change of the "Loading…" sign, written down as it happens
WATCH = """() => { window.seen = []; new MutationObserver(() => { const o = $('#laneLoading'); window.seen.push(o.hidden ? 'hidden' : o.textContent); })
  .observe($('#laneLoading'), { attributes: true, childList: true, characterData: true, subtree: true }); }"""

# remember the download instead of starting it
DOWNLOADS = """() => { window.downloads = []; HTMLAnchorElement.prototype.click = function () { if (this.download) window.downloads.push(this.download); }; }"""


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
        js(SONG, ["Morning", 0])
        js(SONG, ["Evening", 2])
        ids = js("libList().then(l => Object.fromEntries(l.map(x => [x.name, x.id])))")
        js(BACKINGS, ids["Morning"])
        js(WATCH)
        js(DOWNLOADS)

        def look(step):
            wait(300)
            s = js(SHOWN)
            shown.append([step, s])
            return s

        # open a song with two backings; the second one was chosen last time
        ok = js("(id) => openLibSong(id)", ids["Morning"])
        s = look("open Morning")
        seen = js("window.seen")
        shown.append(["loading signs", seen])
        check("opening says so", ok is True and s["status"] == "Ready with vocals and backing. Press Play.", s["status"])
        check("'Loading Morning…' on the lane, then gone", "Loading Morning…" in seen and seen[-1] == "hidden" and s["loading"], str(seen))
        check("the Choose song button is back", s["pickBtn"].startswith("Choose song") and not s["pickOff"], s["pickBtn"])
        check("the chosen backing plays", s["sel"] == 1 and s["backName"] == "Band (from library)" and not s["backClear"] and s["backLen"] > 40000, str(s))
        check("the backing list", s["options"] == ["0 Piano.wav", "1 Band · separated in the app *"] and not s["pick"], str(s["options"]))
        check("the song itself", s["guideLen"] == 1440000 and s["tT"] == 6000 and s["lyrics"] == [[1, "la la"], [4, "lu lu"]] and s["part"] == "Tenor", str(s))
        check("it is remembered as the last song", s["last"] == str(ids["Morning"]) and s["cur"] == {"libId": ids["Morning"], "fromFile": False})

        # choose the other backing
        js("() => { const s = $('#backSel'); s.value = '0'; s.dispatchEvent(new Event('change')); }")
        page.wait_for_function("S.curBackSel === 0")
        s = look("choose Piano")
        check("another backing", s["backName"] == "Piano.wav (from library)" and s["status"] == "Backing: Piano.wav.", s["status"])
        check("…kept with the song", js("(id) => libGet(id).then(s => s.backSel)", ids["Morning"]) == 0)

        # save both backings to downloads
        js("() => $('#backSave').click()")
        js("() => { const s = $('#backSel'); s.value = '1'; s.dispatchEvent(new Event('change')); }")
        page.wait_for_function("S.curBackSel === 1")
        js("() => $('#backSave').click()")
        s = look("save backings")
        check("download names", js("window.downloads") == ["Piano.wav", "Band.mp3"], str(js("window.downloads")))
        check("…and it says where", s["status"] == "Saved Band.mp3 to your downloads.", s["status"])

        # delete: two taps
        js("() => $('#backDel').click()")
        s = look("delete, first tap")
        check("delete asks for a second tap", s["del"] == "Tap again to delete" and s["backs"] == ["Piano.wav", "Band"])
        js("() => $('#backDel').click()")
        page.wait_for_function("S.curBacks.length === 1 && /^Deleted /.test($('#status').textContent)")
        s = look("delete Band")
        check("…gone, the other one plays", s["backs"] == ["Piano.wav"] and s["sel"] == 0 and s["backName"] == "Piano.wav (from library)", str(s))
        check("…and it says so", s["status"] == "Deleted Band from this song.", s["status"])
        check("the song remembers what was deleted", js("(id) => libGet(id).then(s => s.delBacks)", ids["Morning"]) == [{"name": "Band", "sep": True, "size": 48044}], str(js("(id) => libGet(id).then(s => s.delBacks)", ids["Morning"])))
        js("() => $('#backDel').click()")
        js("() => $('#backDel').click()")
        page.wait_for_function("S.curBacks.length === 0 && /^Deleted /.test($('#status').textContent)")
        s = look("delete the last one")
        check("no backing left", s["backName"] == "None loaded." and s["backClear"] and s["pick"] and s["sel"] == -1 and s["backLen"] is None, str(s))

        # a song without backings
        ok = js("(id) => openLibSong(id)", ids["Evening"])
        s = look("open Evening")
        check("a song without backings", ok is True and s["status"].startswith("Ready. The vocals are the guide.") and s["backName"] == "None loaded." and s["pick"], s["status"])
        check("…and its own lyrics and part", s["lyrics"] == [[1, "la la"], [4, "lu lu"]] and s["last"] == str(ids["Evening"]))

        # a song that is not there any more
        ok = js("() => openLibSong(99999)")
        s = look("open a missing song")
        check("a missing song: refused, and it says so", ok is False and s["status"] == "Could not open this song: song not found.", s["status"])
        check("…the loading sign is gone again", s["loading"] and not s["pickOff"])

        # opening the last song again by itself, as at the start
        ok = js("(id) => openLibSong(id, true)", ids["Morning"])
        s = look("open the last song again")
        check("opening the last song says so", ok is True and s["status"].startswith("Opened your last song, Morning. "), s["status"])
        ok = js("() => openLibSong(99999, true)")
        s = look("open a missing last song")
        check("a missing last song: quiet", ok is False and s["status"].startswith("Opening your last song"), s["status"])

        check("no page errors", not errors, "; ".join(errors[:3]))
        browser.close()
    if os.environ.get("PRINT"):
        print(json.dumps(shown, ensure_ascii=False))
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
