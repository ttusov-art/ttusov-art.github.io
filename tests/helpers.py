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
