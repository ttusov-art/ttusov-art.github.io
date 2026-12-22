"""Finds mistakes by reading the code, without running the app.

Run from the repository folder:  python3 tests/check_code.py   (needs Node; downloads ESLint through npx the first time)
1. Syntax errors (a missing bracket stops the app from starting) and names that are used but not defined or
   imported (easy to miss when code moves to a module).
2. Code swallowed by a comment: two checks never ran for weeks because they ended up behind a // (found 17/12/2026).
Unused names are listed as a hint for the next cleanup; they do not fail the check.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = """export default [{ files: ['**/*.mjs'],
  languageOptions: { sourceType: 'module', ecmaVersion: 2024, globals: Object.fromEntries((%s).map((n) => [n, 'readonly'])) },
  rules: { 'no-undef': 'error', 'no-const-assign': 'error', 'no-import-assign': 'error', 'no-func-assign': 'error',
    'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }] } }];"""
# what the browser and the other scripts of the page provide; a name missing here shows up as "not defined"
GLOBALS = """window document navigator location history localStorage sessionStorage indexedDB caches crypto performance console fetch
URL URLSearchParams Blob File Response AbortController TextEncoder TextDecoder DecompressionStream DOMParser Image Event Worker
MutationObserver ResizeObserver IntersectionObserver MediaMetadata MediaRecorder MediaStream AudioContext OfflineAudioContext AudioBuffer AudioWorkletNode
setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame matchMedia getComputedStyle
addEventListener innerWidth innerHeight devicePixelRatio alert prompt Node Element HTMLElement Option CSS Audio screen queueMicrotask
BOOT pcErrors lamejs pdfjsLib""".split()
SWALLOWED = re.compile(r"(?<![:'\"\\/])//\s.*(\bif\(.*\)\s*\{|;\s*return;?\s*\}|\breturn;\s*\})")


def swallowed(text):
    return [i for i, line in enumerate(text.split("\n"), 1) if SWALLOWED.search(line)]


def main():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    bad = [f"index.html:{i}" for i in swallowed(html)]
    for f in sorted((ROOT / "js").rglob("*.js")):
        bad += [f"{f.relative_to(ROOT)}:{i}" for i in swallowed(f.read_text(encoding="utf-8"))]
    print(("  FAIL " if bad else "  ok   ") + "no code swallowed by a comment" + (": " + ", ".join(bad) if bad else ""))

    tmp = Path(tempfile.mkdtemp())
    start = html.index('<script type="module">') + len('<script type="module">')
    above = html[:start].count("\n")  # empty lines, so the line numbers match index.html
    (tmp / "index.mjs").write_text("\n" * above + html[start:html.index("</script>", start)], encoding="utf-8")
    for f in (ROOT / "js").rglob("*.js"):
        if f.name not in ("errors.js", "theme.js"):  # plain scripts, not a module
            shutil.copy(f, tmp / (f.relative_to(ROOT / "js").as_posix().replace("/", "_")[:-3] + ".mjs"))
    (tmp / "eslint.config.mjs").write_text(CONFIG % json.dumps(GLOBALS), encoding="utf-8")
    r = subprocess.run(["npx", "--yes", "eslint@9", "."], cwd=tmp, capture_output=True, text=True, shell=sys.platform == "win32")
    out = r.stdout.replace(str(tmp), "").strip() or r.stderr.strip()
    print(out)
    # a syntax error (a missing bracket) stops the whole page from starting: name it as such (3.2.5 had one)
    broken = "Parsing error" in out
    print(("  FAIL " if broken else "  ok   ") + "the code reads (no syntax error)")
    print(("  ok   " if r.returncode == 0 else "  FAIL ") + "every name is defined")
    raise SystemExit(1 if bad or r.returncode else 0)


if __name__ == "__main__":
    main()
