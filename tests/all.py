"""Runs every check, fast ones first:  python3 tests/all.py   (about 16 minutes; needs Node and: pip install playwright)

python3 tests/all.py --part 2/6   every 6th file, starting with the 2nd: GitHub runs the six parts side by side.
"""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUNS = [["node", "unit.mjs"]] + [[sys.executable, f] for f in
        ("check_code.py", "test_core.py", "test_storage.py", "test_sharing.py", "test_review.py", "test_suggest.py", "test_my_things.py", "test_updates.py", "test_sound.py", "test_piano.py", "test_editor.py", "test_beat.py", "test_graph.py", "test_touch.py", "test_fall.py", "test_fall_editor.py", "test_theme.py", "test_play.py", "test_sheet.py", "test_takes.py", "test_sessions.py", "test_checkup.py", "test_practice.py", "test_warmup.py", "test_library.py", "test_modes.py", "test_open_song.py", "test_wizard.py", "test_separate.py", "test_load_files.py", "test_pitch_line.py", "test_admin.py", "test_mixed_update.py", "test_file_sets.py",
         "test_app.py", "test_offline.py")]
# Keys shares a few files in js/; its tests expect the repository on port 8765
RUNS += [["node", "../keys/tests/unit.mjs"], [sys.executable, "../keys/tests/ui_test.py"], [sys.executable, "../keys/tests/marks_test.py"], [sys.executable, "../keys/tests/sing_test.py"]]
# the checks that are the same in every phone app (mobile.md §14); app-standards lies next to this repository
RUNS += [[sys.executable, "../../app-standards/tests/phone_checks.py", str(HERE / "phone.config.json")]]
if "--part" in sys.argv:
    part, parts = map(int, sys.argv[sys.argv.index("--part") + 1].split("/"))
    RUNS = RUNS[part - 1::parts]
server = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "--directory", str(HERE.parent)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

SHOTS = tempfile.mkdtemp() + "/"
bad = []
for cmd, file, *args in RUNS:
    start = time.time()
    r = subprocess.run([cmd, str(HERE / file), *args], capture_output=True, text=True,
                       env={**os.environ, "SHOTS_DIR": SHOTS})  # the pictures in keys/tests/shots stay as they are
    print(f"{'  ok   ' if r.returncode == 0 else '  FAIL '}{file} ({time.time() - start:.0f} s)", flush=True)
    if r.returncode:
        bad.append(file)
        print("\n".join(line for line in (r.stdout + r.stderr).split("\n") if line.strip() and not line.startswith("  ok")))
server.terminate()
print("\nEverything passed." if not bad else f"\nFailed: {', '.join(bad)}")
raise SystemExit(1 if bad else 0)
