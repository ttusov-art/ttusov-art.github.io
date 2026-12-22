"""What several Playwright tests do with their hands: press a button, answer a dialog, open a song.

    press, say, open_song = actions(js, wait, ids)

js: page.evaluate, wait: page.wait_for_timeout, ids: song name -> library id.
"""

# the same beat and key every time, so the check-ups and recordings measure the same
STEADY = "S.beat = { bpm: 120, offset: 0, bar: 0, bpb: 4, auto: false }; S.mkey = { tonic: 0, mode: 'major', auto: false }"


def actions(js, wait, ids, steady=True, after_open="", say_pause=0):
    """steady: set the beat and key after opening a song; after_open: more JS to run then; say_pause: ms to wait after a dialog answer"""

    def press(sel):
        js("(s) => document.querySelector(s).click()", sel)

    def say(name):
        js("(n) => [...document.querySelectorAll('#dlgBtns button')].find(b => b.textContent === n).click()", name)
        if say_pause:
            wait(say_pause)

    def open_song(name):
        js("(id) => openLibSong(id)", ids[name])
        setup = "; ".join(x for x in (STEADY if steady else "", after_open) if x)
        if setup:
            js(setup)
        wait(150)

    return press, say, open_song


def tab(page, name, wait=True):
    """Press a tab at the bottom: 'listen', 'practise' or 'editor'. wait=False when the switch may ask a question first."""
    page.evaluate("(n) => document.querySelector('#tab' + n[0].toUpperCase() + n.slice(1)).click()", name)
    if wait:
        page.wait_for_function("(n) => document.body.dataset.mode === n", arg=name)


def screen(page, name, open=True):
    """Open or close 'songs' (a tab: closed by going back to the tab you were in) or 'settings' / 'admin' (its button, its Close button)"""
    shown = page.evaluate("(n) => !document.querySelector('#' + n + 'Screen').hidden", name)
    if shown == open:
        return
    page.evaluate("([n, o]) => document.querySelector(o ? '#' + n + 'Btn' : n === 'songs' ? `#tabBar [data-go=${S.mode}]` : '#' + n + 'Close').click()", [name, open])
    page.wait_for_function("([n, o]) => document.querySelector('#' + n + 'Screen').hidden === !o", arg=[name, open])
