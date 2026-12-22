# Sing and the ✕: python3 keys/tests/sing_test.py  (repo served on port 8765)
# The microphone is a stand-in: an oscillator the test tunes, with real sound analysis behind it.
import os
from playwright.sync_api import sync_playwright
URL = 'http://localhost:8765/keys/'
SH = os.environ.get('SHOTS_DIR', 'keys/tests/shots/')

FAKE = """
window.mic = { open: 0, asked: 0, deny: null, wait: null };
navigator.mediaDevices.enumerateDevices = async () => [];
navigator.mediaDevices.getUserMedia = async () => {
  mic.asked++;
  if (mic.wait) await mic.wait;
  if (mic.deny) throw new DOMException('no', mic.deny);
  const c = mic.ctx = new AudioContext(), o = mic.osc = c.createOscillator(), g = mic.gain = c.createGain(), d = c.createMediaStreamDestination();
  o.type = 'triangle'; g.gain.value = 0; o.connect(g).connect(d); o.start();
  const tr = d.stream.getAudioTracks()[0], stop = tr.stop.bind(tr);
  mic.open++; mic.track = tr; tr.stop = () => { mic.open--; stop(); };
  return d.stream;
};
window.sing = m => { mic.gain.gain.value = m === null ? 0 : 0.3; if (m !== null) mic.osc.frequency.value = 440 * 2 ** ((m - 69) / 12); };
"""
# the installed app: the whole screen from the start
APP = """
const real = window.matchMedia.bind(window);
window.matchMedia = q => q.includes('display-mode: fullscreen') ? { matches: true, addEventListener() {} } : real(q);
window.closed_ = 0; window.close = () => { window.closed_++; };
"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    errors = []

    def open_page(scripts, **ctx):
        page = b.new_context(**ctx).new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        for s in scripts:
            page.add_init_script(s)
        page.goto(URL)
        page.wait_for_selector('#keys rect[data-m="60"]', state='attached')
        return page

    def lit(page, m):
        page.wait_for_function("m => { const r = [...document.querySelectorAll('#keys rect.sung')].map(r => +r.dataset.m); return m === null ? !r.length : r.length === 1 && r[0] === m; }", arg=m)

    # how far the dot is from the middle of a key, in key widths
    DOT = """m => { const mid = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
      return (mid(document.querySelector('#kbVoice')) - mid(document.querySelector('#keys rect[data-m="' + m + '"]'))) / document.querySelector('#keys rect.w').getBoundingClientRect().width; }"""
    W0 = "JSON.parse(localStorage.getItem('keys-settings-v1') || '{}').w0"
    phone = dict(viewport={'width': 915, 'height': 412}, is_mobile=True, has_touch=True, device_scale_factor=2)

    # --- laptop: the key lights, the dot moves, silence switches it off
    page = open_page([FAKE], viewport={'width': 1366, 'height': 768})
    assert not page.is_visible('.top .exit'), 'no ✕ in an ordinary browser tab'
    page.keyboard.press('v')
    page.wait_for_function("window.mic.open === 1")
    page.evaluate("sing(57)"); lit(page, 57)
    page.wait_for_function("([f, m]) => Math.abs(eval(f)(m)) < 0.05", arg=[DOT, 57])
    page.evaluate("sing(57.4)")
    page.wait_for_function("([f, m]) => { const d = eval(f)(m); return d > 0.13 && d < 0.27; }", arg=[DOT, 57])   # 40 cents of half a white key
    lit(page, 57)
    page.screenshot(path=SH + 'sing-laptop.png')
    page.evaluate("sing(58)"); lit(page, 58)      # a black key
    page.screenshot(path=SH + 'sing-black.png')
    before = page.evaluate(W0)
    # playing at the same time: both show
    page.keyboard.down('a')
    assert page.evaluate("document.querySelector('#keys rect[data-m=\"48\"]').classList.contains('on')")
    lit(page, 58)
    # off the screen while a key is held: nothing moves; after letting go the piano follows
    page.evaluate("sing(43)"); lit(page, 43)
    page.wait_for_timeout(700)
    assert page.evaluate(W0) == before, 'the keys moved under a finger'
    page.keyboard.up('a')
    page.wait_for_function("() => { const r = document.querySelector('#keys rect[data-m=\"43\"]').getBoundingClientRect(); return r.left > 400 && r.right < 950; }")
    # zoom draws the keys again: the voice stays on them
    page.keyboard.press('+'); lit(page, 43)
    page.evaluate("sing(null)"); lit(page, None)
    assert not page.is_visible('#kbVoice')
    # off: the microphone is closed
    page.evaluate("sing(60)"); lit(page, 60)
    page.click('#singBtn'); lit(page, None)
    assert page.evaluate("mic.open") == 0 and page.get_attribute('#singBtn', 'aria-pressed') == 'false'
    # switched off while the browser still asks: the late answer is dropped
    page.evaluate("void (mic.wait = new Promise(ok => { mic.go = ok; }))")
    n = page.evaluate("mic.asked")
    page.click('#singBtn'); page.wait_for_function("n => mic.asked > n", arg=n); page.click('#singBtn')
    page.evaluate("mic.go()"); page.wait_for_function("mic.track.readyState === 'ended'")
    assert page.evaluate("mic.open") == 0 and page.get_attribute('#singBtn', 'aria-pressed') == 'false'
    # not allowed: said, with the way out
    page.evaluate("mic.wait = null; mic.deny = 'NotAllowedError'"); page.click('#singBtn')
    page.wait_for_function("document.querySelector('#status').textContent.includes('site settings')")
    assert page.get_attribute('#singBtn', 'aria-pressed') == 'false'
    # unplugged
    page.evaluate("mic.deny = null"); page.click('#singBtn'); page.wait_for_function("window.mic.open === 1")
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Sing a note')")
    page.evaluate("mic.track.dispatchEvent(new Event('ended'))")
    page.wait_for_function("document.querySelector('#status').textContent.includes('switched off')")
    # full screen in a tab: the ✕ ends it, also with Keys only
    page.keyboard.press('Enter'); page.wait_for_selector('.top .exit', state='visible')
    page.click('.top .exit'); page.wait_for_function("!document.fullscreenElement")
    page.wait_for_selector('.top .exit', state='hidden')
    page.keyboard.press('0'); assert page.is_visible('#showBars') and not page.is_visible('.corner .exit')
    page.keyboard.press('Enter'); page.click('.corner .exit'); page.wait_for_function("!document.fullscreenElement")

    # --- the installed app on a phone
    page = open_page([FAKE, APP], **phone)
    page.tap('#singBtn'); page.wait_for_function("window.mic.open === 1"); page.evaluate("sing(60.3)"); lit(page, 60)
    page.screenshot(path=SH + 'sing-phone.png')
    page.tap('.top .exit'); assert page.evaluate("closed_") == 1
    page.wait_for_function("document.querySelector('#status').textContent.includes('Swipe up')")   # where closing is not possible
    page.tap('#bareBtn'); page.screenshot(path=SH + 'exit-bare.png')
    page.tap('.corner .exit'); assert page.evaluate("closed_") == 2
    page.tap('#showBars')
    # a recorded loop: asks once
    page.tap('#loopBtn'); page.tap('#keys rect[data-m="60"]', position={'x': 8, 'y': 150})
    page.tap('.top .exit'); assert page.evaluate("closed_") == 2
    assert 'loop is not saved' in page.inner_text('#status')
    page.tap('.top .exit'); assert page.evaluate("closed_") == 3
    # leaving the app closes the microphone
    page.evaluate("Object.defineProperty(document, 'hidden', { value: true }); document.dispatchEvent(new Event('visibilitychange'))")
    assert page.evaluate("mic.open") == 0

    # --- every phone width, with the ✕: nothing cut off, big enough
    for w, h in [(340, 720), (360, 780), (412, 915), (780, 360), (915, 412)]:
        page = open_page([FAKE, APP], viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True, device_scale_factor=2)
        for sel in ['.top .exit', '#singBtn', '#loopBtn', '#helpBtn']:
            r = page.locator(sel).bounding_box()
            inside = r['x'] >= 0 and r['x'] + r['width'] <= w and r['y'] + r['height'] <= h
            print(w, sel, round(r['x']), round(r['x'] + r['width']), 'x', round(r['height']), '' if inside else 'CUT OFF')
            assert inside, (w, sel, r)
        # with a loop its three buttons are there too
        page.tap('#loopBtn'); page.tap('#keys rect[data-m="60"]', position={'x': 8, 'y': 100})
        page.wait_for_function("document.querySelector('#loopT').textContent.includes('Close')")
        page.wait_for_timeout(500)   # a loop shorter than 0.4 s counts as a double tap
        page.tap('#loopBtn')
        r = page.locator('#lpClear').bounding_box()
        print(w, '#lpClear', round(r['x']), round(r['x'] + r['width']))
        assert r['x'] + r['width'] <= w and r['y'] + r['height'] <= h, (w, r)
        page.screenshot(path=f'{SH}sing-{w}.png')

    print('page errors:', errors); assert not errors
    print('sing tests: all passed')
    b.close()
