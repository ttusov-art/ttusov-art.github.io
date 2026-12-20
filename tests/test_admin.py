"""The admin panel, member tips and the usage count (moved out of index.html in 3.1.15): unlocking as moderator or
approver, locking again, "use this phone like a member", the tip after a song, and counting phones once a day.
A pretend inbox (https://inbox.test/) knows the review key MODKEY and the approver key APPKEY. Made-up data only.

Run from the repository folder:  python3 tests/test_admin.py   (needs: pip install playwright)
With PRINT=1 it also prints a fingerprint of the results, to compare two versions of the code.
"""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

INBOX = "https://inbox.test/exec"
calls = []


def inbox(route):
    req = route.request
    q = {k: v[0] for k, v in parse_qs(urlsplit(req.url).query).items()}
    if req.method == "POST":
        q = json.loads(req.post_data or "{}")
    calls.append({k: q[k] for k in sorted(q) if k not in ("dev",)})
    a, key = q.get("action"), q.get("key")
    if a == "list":
        body = {"ok": True, "items": []} if key == "MODKEY" else {"ok": False, "error": "wrong review key"}
    elif a == "alist":
        body = {"ok": True, "items": []} if key == "APPKEY" else {"ok": False, "error": "wrong approver key"}
    elif a == "usage":
        body = {"ok": True, "days": {q["today"]: 3}, "phones7": 5, "phones30": 9, "phonesAll": 12}
    elif a == "hello":
        body = {"ok": True}
    else:
        body = {"ok": True, "items": [], "reqs": []}
    route.fulfill(json=body, headers={"Access-Control-Allow-Origin": "*"})


STATE = """() => { const h = id => { const e = document.getElementById(id); return e ? e.hidden : 'none'; };
  return { lock: h('adminLock'), ap: h('apBox'), apParts: $('#apParts').textContent, tools: h('adminTools'), urlRow: h('lockUrlRow'),
           owner: h('ownerBox'), ownerParts: $('#ownerParts').textContent, lyr: h('lyrTools'), pitch: h('pitchTools'),
           tips: [...document.querySelectorAll('.member-tip')].map(e => e.hidden ? '1' : '0').join(''), lockText: $('#lockText').textContent,
           status: $('#status').textContent, sug: localStorage.getItem('pc-sugkey'), app: localStorage.getItem('pc-appkey') }; }"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []
        ctx = browser.new_context(viewport={"width": 1000, "height": 900})
        ctx.route("https://inbox.test/**", inbox)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(f"if (!sessionStorage.getItem('pc-test-set')) {{ sessionStorage.setItem('pc-test-set', '1'); localStorage.clear(); localStorage.setItem('pc-sugurl', '{INBOX}'); }}")
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js = page.evaluate
        state = lambda: js(STATE)
        # the admin panel is in the closed settings: set and press its controls through the page
        fill = lambda sel, v: js("([s, v]) => { $(s).value = v; }", [sel, v])
        press = lambda sel: js("s => void $(s).click()", sel)

        # a member's phone (inbox known, no key): tips shown, the usage question after 3 s
        out["member"] = state()
        check("a member sees the lock and the member tips", not out["member"]["lock"] and out["member"]["tools"] and "0" in out["member"]["tips"], str(out["member"]))
        page.wait_for_timeout(3300)
        out["note"] = js("$('#useNote').hidden")
        check("the usage question appears after 3 s", out["note"] is False)
        press("#useNoteOk")
        page.wait_for_timeout(300)
        out["yes"] = [js("localStorage.getItem('pc-usage')"), js("$('#usageOn').checked"), js("$('#status').textContent"), js("$('#useNote').hidden"),
                      js("localStorage.getItem('pc-hello')") is not None, [c["action"] for c in calls if c.get("action") == "hello"]]
        check("Yes counts this phone and says hello once", out["yes"][:2] == ["1", True] and out["yes"][4] and out["yes"][5] == ["hello"], str(out["yes"]))
        js("usageHello()")
        page.wait_for_timeout(300)
        check("…not twice the same day", [c["action"] for c in calls].count("hello") == 1, str(calls))
        js("{ const b = $('#usageOn'); b.checked = false; b.dispatchEvent(new Event('change')); }")   # in the closed settings
        out["off"] = [js("localStorage.getItem('pc-usage')"), js("$('#status').textContent")]
        check("switching it off is saved and said", out["off"][0] == "0" and "not counted" in out["off"][1], str(out["off"]))

        # the tip after a song
        js("S.endTipShown = null; S.cur = S.cur || {}; S.cur.warmup = false; endTipMaybe()")
        out["tip"] = [js("$('#endTip').hidden"), js("$('#tabEditor').classList.contains('next-step')")]
        js("endTipMaybe(); endTipHide()")
        out["tip"] += [js("$('#endTip').hidden"), js("$('#tabEditor').classList.contains('next-step')")]
        js("S.endTipShown = null; localStorage.setItem('pc-endtip-off', '1'); endTipMaybe()")
        out["tip"].append(js("$('#endTip').hidden"))
        check("the tip after a song shows once, hides, and stays off after Don't show again", out["tip"] == [False, True, True, False, True], str(out["tip"]))

        # unlock: a wrong key, the approver key, then the review key
        fill("#sugKeyIn", "")
        press("#adminUnlock")
        out["empty"] = js("$('#lockText').textContent")
        fill("#sugKeyIn", "nonsense")
        press("#adminUnlock")
        page.wait_for_function("$('#lockText').textContent !== 'Checking…'")
        out["wrong"] = state()
        check("a wrong key: says so, saves nothing", out["wrong"]["lockText"] == "That key is not right." and not out["wrong"]["sug"] and not out["wrong"]["app"], str(out["wrong"]))
        fill("#sugKeyIn", "APPKEY")
        js("void $('#sugKeyIn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))")
        page.wait_for_function("localStorage.getItem('pc-appkey')")
        page.wait_for_timeout(300)
        out["approver"] = state()
        check("the approver key unlocks approving", out["approver"]["lock"] and not out["approver"]["ap"] and out["approver"]["tools"]
              and "Approving is unlocked" in out["approver"]["status"], str(out["approver"]))
        press("#apLock")
        out["apLocked"] = state()
        check("Lock approving locks it again", not out["apLocked"]["app"] and not out["apLocked"]["lock"] and "Approving is locked" in out["apLocked"]["status"], str(out["apLocked"]))
        n = len(calls)
        fill("#sugKeyIn", "MODKEY")
        press("#adminUnlock")
        page.wait_for_function("localStorage.getItem('pc-sugkey')")
        page.wait_for_timeout(500)
        out["moderator"] = state()
        out["modCalls"] = sorted({c.get("action") for c in calls[n:]})
        check("the review key unlocks admin", out["moderator"]["lock"] and not out["moderator"]["tools"] and not out["moderator"]["lyr"]
              and "0" not in out["moderator"]["tips"] and out["moderator"]["status"] == "Admin unlocked on this device.", str(out["moderator"]))
        check("…and fetches the inbox, the requests and the usage count", "usage" in out["modCalls"] and "list" in out["modCalls"], str(out["modCalls"]))
        out["usage"] = [js("$('#useAdmin').hidden"), js("$('#useText').textContent"), js("$('#useBars').children.length"), js("$('#useBars').querySelectorAll('i:not(.z)').length")]
        check("the moderator sees the usage count", out["usage"][0] is False and out["usage"][1].startswith("3 phones today · 5 phones in the last 7 days")
              and out["usage"][2:] == [30, 1], str(out["usage"]))
        press("#adminLockBtn")
        out["modLocked"] = state()
        check("Lock admin locks it again", not out["modLocked"]["sug"] and out["modLocked"]["status"] == "Admin locked on this device.", str(out["modLocked"]))

        # a moderator phone switching over to a member's
        js("localStorage.setItem('pc-owner-parts', JSON.stringify(S.parts.slice(0, 1))); paintAdmin()")
        out["ownerBox"] = state()
        check("the owner box names this phone's parts", not out["ownerBox"]["owner"] and out["ownerBox"]["ownerParts"] == js("S.parts[0]"), str(out["ownerBox"]))
        press("#ownerRelease")
        page.click("#dlgView button:has-text('Cancel')")
        page.wait_for_timeout(200)
        check("Cancel keeps it as it was", js("localStorage.getItem('pc-owner-parts')") is not None)
        press("#ownerRelease")
        page.click("#dlgView button:has-text('Switch over')")
        page.wait_for_function("$('#status').textContent.startsWith('Done:')", timeout=15000)
        out["released"] = state() | {"owner-parts": js("localStorage.getItem('pc-owner-parts')")}
        check("Switch over makes it a member's phone", out["released"]["owner-parts"] is None and out["released"]["owner"], str(out["released"]))
        check("no page errors", not errors, str(errors))

        if os.environ.get("PRINT"):
            print("PRINT " + json.dumps(out, sort_keys=True))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
