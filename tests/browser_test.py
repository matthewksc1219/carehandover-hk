#!/usr/bin/env python3
"""Browser test + screenshots using headless Chromium (no Playwright dependency).
Loads index.html?demo=1&autotest=1 at several widths, checks in-page autotest
(includes horizontal-overflow check), captures screenshots and a print PDF.
Screenshots stay local (not pushed to GitHub)."""
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)
URL = (ROOT / "index.html").as_uri() + "?demo=1"

CANDIDATES = [
    pathlib.Path.home() / ".cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell",
    pathlib.Path(shutil.which("chromium") or "/nonexistent"),
    pathlib.Path(shutil.which("chromium-browser") or "/nonexistent"),
    pathlib.Path(shutil.which("google-chrome") or "/nonexistent"),
]
CHROME = next((str(p) for p in CANDIDATES if p.exists()), None)
if not CHROME:
    print("FAIL - no headless Chromium found")
    sys.exit(1)

checks = []
def ok(cond, name):
    checks.append((bool(cond), name))
    print(("  ok - " if cond else "  FAIL - ") + name)

def run_chrome(args, timeout=60):
    return subprocess.run([CHROME, "--headless", "--disable-gpu", "--no-sandbox",
                           "--hide-scrollbars", "--virtual-time-budget=5000"] + args,
                          capture_output=True, text=True, timeout=timeout)

for name, size in [("mobile360", "360,740"), ("mobile", "390,844"), ("tablet", "768,1024"),
                   ("tablet-land", "1024,768"), ("desktop", "1280,900")]:
    res = run_chrome([f"--window-size={size}", "--dump-dom", URL + "&autotest=1"])
    dom = res.stdout
    m = re.search(r"AUTOTEST (\d+)/(\d+) :: ([^<]+)", dom)
    ok(m is not None and m.group(1) == m.group(2) and "FAIL" not in m.group(3),
       f"autotest pass at {size} ({m.group(0)[:160] if m else 'missing'})")
    out = SHOTS / f"{name}.png"
    r = run_chrome([f"--window-size={size}", f"--screenshot={out}", URL])
    ok(out.exists() and out.stat().st_size > 5000,
       f"{name} screenshot captured ({out.stat().st_size if out.exists() else 0} bytes)")

res = run_chrome(["--dump-dom", URL + "&autotest=1"])
ok("寫今日交更" in res.stdout, "write handover entry visible on first screen")
ok("照顧者交更本" in res.stdout, "app title rendered")

pdf = SHOTS / "print-preview.pdf"
r = run_chrome([f"--print-to-pdf={pdf}", "--no-pdf-header-footer", URL])
ok(pdf.exists() and pdf.stat().st_size > 3000,
   f"print PDF generated ({pdf.stat().st_size if pdf.exists() else 0} bytes)")

failed = [n for c, n in checks if not c]
print(f"\n{len(checks) - len(failed)}/{len(checks)} browser checks passed")
sys.exit(1 if failed else 0)
