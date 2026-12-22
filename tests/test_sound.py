"""Sound and microphone: volumes, the three key sounds, starting and stopping the microphone, Bluetooth headsets, recording.

Run from the repository folder:  python3 tests/test_sound.py   (needs: pip install playwright)
The microphones are pretend ones: window.mics lists what is connected, each one sings a steady G3 (196 Hz).
"""
import functools
import threading
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from test_offline import ROOT, Site, check, failed, ready

FAKE = """(() => {
  const phone = { deviceId: 'phone', label: 'Speakerphone' }, buds = { deviceId: 'buds', label: 'Bluetooth headset' };
  window.mics = { phone: [{ deviceId: 'default', label: 'Default' }, phone], bt: [{ deviceId: 'default', label: 'Default' }, phone, buds] };
  window.plugged = window.mics.phone; window.allowed = false; window.deny = false; window.wait = 0; window.opened = [];
  const md = navigator.mediaDevices;
  md.enumerateDevices = async () => window.plugged.map(d => ({ kind: 'audioinput', deviceId: d.deviceId, label: window.allowed ? d.label : '' }));
  md.getUserMedia = async ({ audio }) => {
    const want = audio.deviceId && audio.deviceId.exact, dev = window.plugged.find(d => d.deviceId === (want || 'default'));
    if (window.wait) await new Promise(r => setTimeout(r, window.wait));
    if (window.deny) throw new DOMException('no', 'NotAllowedError');
    if (!dev) throw new DOMException('gone', 'OverconstrainedError');
    window.allowed = true;
    const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(), out = c.createMediaStreamDestination();
    o.frequency.value = 196; g.gain.value = 0.4; o.connect(g).connect(out); o.start();
    const track = out.stream.getAudioTracks()[0];
    track.getSettings = () => ({ deviceId: dev.deviceId });
    window.opened.push({ id: dev.deviceId, track });
    return out.stream;
  };
})()"""


def main():
    srv = ThreadingHTTPServer(("localhost", 0), functools.partial(Site, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        errors = []

        def phone(**storage):
            page = browser.new_context(viewport={"width": 1000, "height": 900}).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(FAKE)
            for k, v in storage.items():
                page.add_init_script(f"if (!sessionStorage.getItem('i-{k}')) {{ sessionStorage.setItem('i-{k}', '1'); localStorage.setItem('{k.replace('_', '-')}', '{v}'); }}")
            page.goto(f"http://localhost:{srv.server_port}/")
            ready(page)
            return page

        status = lambda page: page.inner_text("#status")
        opened = lambda page: page.evaluate("opened.map(x => x.id + ' ' + x.track.readyState)")
        live = lambda page: page.evaluate("opened.filter(x => x.track.readyState === 'live').map(x => x.id)")
        mic_on = lambda page: page.evaluate("$('#micOn').checked")
        choices = lambda page: page.evaluate("[...$('#micSel').options].map(o => o.textContent + (o.selected ? ' *' : ''))")

        # ---------- volumes ----------
        page = phone()
        near = lambda a, b: all(abs(x - y) < 0.002 for x, y in zip(a, b))
        gains = lambda: page.evaluate("[S.gGuide, S.gBack, S.gTone, S.gMet].map(g => g.gain.value)")
        page.evaluate("""ensureCtx(); $('#volGuide').value = 0.8; $('#volBack').value = 0.6; $('#volTone').value = 0.4; $('#volMet').value = 0.5;
            Object.assign(S, { normGuide: 1, normBack: 1, guideMuted: false, backMuted: false, toneMuted: false }); applyGains()""")
        check("the sliders set the volumes", near(gains(), [0.8, 0.6, 0.14, 0.45]), str(gains()))
        page.evaluate("S.guideMuted = S.backMuted = S.toneMuted = true; applyGains()")
        check("switched off is silent", near(gains(), [0, 0, 0, 0.45]), str(gains()))
        page.evaluate("""S.guideMuted = S.backMuted = false; const b = (v) => { const x = S.ctx.createBuffer(1, 48000, 48000); x.getChannelData(0).fill(v); return x; };
            S.guideBuf = b(0.05); S.backBuf = b(0.6); normalize()""")
        check("quiet and loud songs are evened out", near(page.evaluate("[S.normGuide, S.normBack]"), [3, 0.3]) and near(gains(), [2.4, 0.18]), str(gains()))

        # ---------- the key sounds ----------
        page.evaluate("S.ctx.resume()")
        voice = lambda sound: page.evaluate("""([sound]) => { const v = voiceOn(60, sound, S.limiter, 0.2);
            const r = { n: v.oscs.length, f: v.oscs[0].frequency ? Math.round(v.oscs[0].frequency.value * 10) / 10 : null, rate: v.oscs[0].playbackRate ? v.oscs[0].playbackRate.value : null, mul: v.mul, out: v.out.gain.value };
            voiceOff(v, true); return r; }""", [sound])
        tone, piano = voice("tone"), voice("piano")
        check("tone: one oscillator at C4", tone["n"] == 1 and tone["f"] == 261.6 and tone["mul"] == 1, str(tone))
        check("simple piano: five partials", piano["n"] == 5 and abs(piano["f"] - 261.7) < 0.2, str(piano))
        page.evaluate("grandLoad(60)")
        grand = voice("grand")
        check("grand piano: the recorded note, evened out", grand["rate"] == 1 and grand["mul"] > 0 and abs(grand["out"] - 0.2 * grand["mul"]) < 0.01, str(grand))
        page.evaluate("$('#volTone').value = 0.5")
        loud = page.evaluate("keyVol()")
        page.evaluate("$('#volTone').value = 0")
        check("keys still sound quietly with the tone at off", abs(loud - 0.225) < 1e-6 and abs(page.evaluate("keyVol()") - 0.054) < 1e-6)

        # ---------- the microphone ----------
        check("before the first use no names are shown", choices(page) == ["Turn on the microphone to choose one *"], str(choices(page)))
        check("it starts", page.evaluate("startMic()") is True and live(page) == ["default"] and page.evaluate("$('#micDot').classList.contains('live')"))
        # the sound may arrive late on a busy machine: wait for the note, not for half a second (22/12/2026)
        heard = page.evaluate("""async () => { let m = NaN;
            for (let i = 0; i < 100 && !(Math.abs(m - 55) < 0.1); i++) { await new Promise(r => setTimeout(r, 100)); m = micPitch(null); }
            return m; }""")
        check("it hears the note", abs(heard - 55) < 0.1, str(heard))
        page.evaluate("S.cal = { from: 0, to: 1e9, chunks: [] }")
        page.wait_for_timeout(500)
        rec = page.evaluate("(() => { const c = S.cal.chunks; S.cal = null; return [c.length, Math.max(...c[0].d), c[1].t - c[0].t - c[0].d.length / S.ctx.sampleRate]; })()")
        check("the recorder gets the sound without gaps", rec[0] > 4 and rec[1] > 0.3 and abs(rec[2]) < 0.001, str(rec))
        check("now the microphones have names", choices(page) == ["Default *", "Phone microphone (Speakerphone)"], str(choices(page)))
        page.evaluate("stopMic()")
        check("it stops", live(page) == [] and page.evaluate("S.mic === null && S.recNode === null && !$('#micDot').classList.contains('live')"))

        # ---------- not allowed ----------
        page.evaluate("window.deny = true; if ($('#micOn').checked) $('#micOn').click(); $('#micOn').click()")
        page.wait_for_timeout(300)
        check("not allowed: says what to do and switches off", "was not allowed" in status(page) and not mic_on(page), status(page))
        page.evaluate("window.deny = false")

        # ---------- Bluetooth headphones ----------
        page = phone()
        page.evaluate("window.plugged = window.mics.bt; window.allowed = true")
        page.evaluate("startMic()")
        page.wait_for_timeout(200)
        check("Bluetooth: the phone's own microphone is used", opened(page) == ["default ended", "phone live"] and "Singing into the phone’s microphone" in status(page), str(opened(page)))
        check("Bluetooth: call-mode choices are left out", choices(page) == ["Phone microphone (Speakerphone), best with Bluetooth *"], str(choices(page)))
        page = phone(pc_mic="buds")
        page.evaluate("window.plugged = window.mics.bt; window.allowed = true")
        page.evaluate("startMic()")
        check("a remembered headset microphone is forgotten", live(page) == ["phone"] and page.evaluate("localStorage.getItem('pc-mic')") is None, str(opened(page)))
        page = phone(pc_mic="unplugged")
        page.evaluate("startMic()")
        check("a remembered microphone that is gone: the default is used", live(page) == ["default"] and page.evaluate("localStorage.getItem('pc-mic')") is None, str(opened(page)))
        page.evaluate("stopMic()")
        page = phone(pc_mic="phone")
        page.evaluate("startMic()")
        check("a chosen microphone is kept", live(page) == ["phone"] and page.evaluate("localStorage.getItem('pc-mic')") == "phone", str(opened(page)))

        # ---------- while the browser is still asking ----------
        page = phone()
        page.evaluate("window.wait = 400; void startMic(); void startMic()")
        page.wait_for_timeout(1000)
        one = opened(page)
        page.evaluate("stopMic()")
        check("started twice at once: one microphone, and it stops", one == ["default live"] and live(page) == [], f"{one}, after stopping: {live(page)}")
        page.evaluate("if ($('#micOn').checked) $('#micOn').click(); opened.length = 0; $('#micOn').click(); $('#micOn').click()")
        page.wait_for_timeout(1000)
        check("switched off while the browser asks: it stays off", live(page) == [] and not mic_on(page) and page.evaluate("S.mic === null"), str(opened(page)))
        check("and nobody is told it was not allowed", "not allowed" not in status(page), status(page))
        page.evaluate("opened.length = 0; $('#micOn').click(); $('#micOn').click(); $('#micOn').click()")
        page.wait_for_timeout(1500)
        check("off and on again: it listens", live(page) == ["default"] and mic_on(page), f"{opened(page)} {mic_on(page)}")

        check("no page errors", not errors, str(errors))
        browser.close()
    print("\nAll checks passed." if not failed else f"\n{len(failed)} failed: {failed}")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
