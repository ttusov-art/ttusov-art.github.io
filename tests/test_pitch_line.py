"""The pitch line and the voice ranges (moved out of index.html in 3.1.14): which range a part uses, finding the pitch
line in a recording, and setting a new target line. Made-up sound only.

Run from the repository folder:  python3 tests/test_pitch_line.py   (needs: pip install playwright)
With PRINT=1 it also prints a fingerprint of the results, to compare two versions of the code.
"""
import functools
import json
import os
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

PARTS = ["Bass", "Baritone", "Tenor 2", "Alto 1", "Soprano", "Mezzo", "high treble", "", None]

RANGES = """(parts) => {
  const out = {};
  localStorage.removeItem('pc-partrange');
  out.defaults = parts.map(p => defaultRange(p));
  localStorage.setItem('pc-partrange', JSON.stringify({ 'Tenor 2': 'high', 'Alto 1': 'bogus', Bass: 'low' }));
  out.stored = parts.map(p => rangeKey(p));
  S.part = 'Tenor 2'; out.noArg = rangeKey();
  S.curPart = null; out.cur = curRange().label;
  S.curPart = 'Alto 1'; out.curPart = curRange().label;
  S.curPart = 'Bass'; out.curBass = curRange().mic;
  localStorage.setItem('pc-partrange', '{broken');
  out.broken = [partRanges(), rangeKey('Soprano'), rangeKey('Bass')];
  localStorage.setItem('pc-partrange', 'null');
  out.nullList = partRanges();
  localStorage.removeItem('pc-partrange');
  S.part = 'Bass'; S.curPart = null;
  setPartRange('high');
  out.afterSet = [localStorage.getItem('pc-partrange'), rangeKey('Bass'), curRange().label, $('#status').textContent];
  S.part = 'Alto 1'; setPartRange('low');
  out.afterSet2 = [localStorage.getItem('pc-partrange'), $('#status').textContent];
  localStorage.removeItem('pc-partrange'); S.part = 'Bass';
  return out;
}"""

# two seconds of 220 Hz, a short rest, then 330 Hz with a little vibrato
PITCH = """async (rk) => {
  const sr = 44100, n = sr * 4.5, oc = new OfflineAudioContext(1, n, sr), buf = oc.createBuffer(1, n, sr), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { const t = i / sr;
    d[i] = t < 2 ? 0.5 * Math.sin(2 * Math.PI * 220 * t) : t < 2.5 ? 0 : 0.5 * Math.sin(2 * Math.PI * 330 * t + 2 * Math.sin(2 * Math.PI * 5 * t)); }
  const prog = [];
  const pl = await pitchLineOf(buf, (p) => prog.push(+p.toFixed(2)), rk);
  let k = 0, s = 0, lo = 1e9, hi = -1e9; for (const v of pl.mm) if (v === v) { k++; s += v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { n: pl.tt.length, mm: pl.mm.length, hop: pl.hop, t0: pl.t0, last: +pl.tt[pl.tt.length - 1].toFixed(4), voiced: k,
           sum: +s.toFixed(2), lo: +lo.toFixed(2), hi: +hi.toFixed(2), prog: [prog.length > 0, prog.length ? prog[prog.length - 1] : null],
           types: [pl.tt.constructor.name, pl.mm.constructor.name] };
}"""

TARGET = """() => {
  const out = [];
  const t = Float32Array.from({ length: 400 }, (_, i) => i * 0.02), m = Float32Array.from({ length: 400 }, (_, i) => i < 50 ? NaN : 48 + (i % 80 < 40 ? 0 : 2));
  for (const orig of [undefined, m.map(v => v + 1), new Float32Array(3)]) {
    S.undo = [1, 2]; S.redo = [3]; S.sel = { a: 1, b: 2 }; S.viewManual = true; S.ovwImg = 'old'; const tok = S.stripTok || 0;
    setTarget(t, m, orig);
    let so = 0; for (const v of S.tMorig) if (v === v) so += v;
    out.push({ same: [S.tT === t, S.tM === m, S.tMorig !== m && S.tMorig !== orig], orig: [S.tMorig.constructor.name, S.tMorig.length, +so.toFixed(1)],
               cleared: [S.undo.length, S.redo.length, S.sel, S.viewManual, S.ovwImg], tok: (S.stripTok || 0) - tok,
               onsets: S.onsets && S.onsets.length, tim: S.tim && [S.tim.next, S.tim.res.size], redoOff: document.getElementById('edRedo') && document.getElementById('edRedo').disabled,
               view: [typeof S.v0, typeof S.v1] });
  }
  return out;
}"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        errors = []
        page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://localhost:{srv.server_port}/")
        ready(page)
        js = page.evaluate

        r = js(RANGES, PARTS)
        check("high voices get the high range by their name", r["defaults"] == ["low", "low", "low", "high", "high", "high", "high", "low", "low"], str(r["defaults"]))
        check("a stored range wins; an unknown one falls back", r["stored"] == ["low", "low", "high", "high", "high", "high", "high", "low", "low"], str(r["stored"]))
        check("no part given: the chosen part", r["noArg"] == "high")
        check("curRange follows the open song's part first", r["cur"].startswith("High") and r["curPart"].startswith("High"), f"{r['cur']} / {r['curPart']}")
        check("a broken stored list counts as empty", r["broken"] == [{}, "high", "low"] and r["nullList"] == {}, str(r["broken"]))
        check("setPartRange saves it and says so", json.loads(r["afterSet"][0]) == {"Bass": "high"} and r["afterSet"][1] == "high"
              and "Bass now uses high voice" in r["afterSet"][3], str(r["afterSet"]))

        pl = {rk or "default": js(PITCH, rk) for rk in ("low", "high", None)}
        check("the pitch line covers the recording", all(abs(x["last"] - 4.5) < 0.1 and x["n"] == x["mm"] for x in pl.values()), str(pl))
        check("…finds the two notes (A3 = 57, about E4 = 64)", all(55.5 < x["lo"] < 57.5 and 62 < x["hi"] < 66 for x in pl.values()), str(pl))
        check("…and reports its progress", all(x["prog"][0] for x in pl.values()), str(pl))

        tg = js(TARGET)
        check("setTarget keeps the new line and clears undo, selection and view", all(x["same"][:2] == [True, True] and x["cleared"] == [0, 0, None, False, None] and x["tok"] == 1 for x in tg), str(tg))
        check("…the original line: copied when it fits, else the new line", [x["orig"][1] for x in tg] == [400, 400, 400] and tg[1]["orig"][2] > tg[0]["orig"][2], str([x["orig"] for x in tg]))
        check("…and finds the note starts again", all(x["onsets"] and x["tim"] == [0, 0] for x in tg), str(tg))
        check("no page errors", not errors, str(errors))

        if os.environ.get("PRINT"):
            print("PRINT " + json.dumps({"ranges": r, "pitch": pl, "target": tg}, sort_keys=True))
        browser.close()
    print("\nEverything passed." if not failed else f"\nFailed: {', '.join(failed)}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
