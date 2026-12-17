"""Runs every check, fast ones first:  python3 tests/all.py   (about 7 minutes; needs Node and: pip install playwright)"""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUNS = [["node", "unit.mjs"]] + [[sys.executable, f] for f in
        ("check_code.py", "test_core.py", "test_storage.py", "test_sharing.py", "test_review.py", "test_suggest.py", "test_piano.py",
         "test_app.py", "test_offline.py")]

bad = []
for cmd, file in RUNS:
    r = subprocess.run([cmd, str(HERE / file)], capture_output=True, text=True)
    print(("  ok   " if r.returncode == 0 else "  FAIL ") + file, flush=True)
    if r.returncode:
        bad.append(file)
        print("\n".join(line for line in (r.stdout + r.stderr).split("\n") if line.strip() and not line.startswith("  ok")))
print("\nEverything passed." if not bad else f"\nFailed: {', '.join(bad)}")
raise SystemExit(1 if bad else 0)
