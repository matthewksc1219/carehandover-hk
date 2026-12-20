#!/usr/bin/env python3
"""Secret / ad / tracker scan before upload. Exit 1 on any hit."""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
PATTERNS = [
    (r"sk-[A-Za-z0-9]{20,}", "possible API key"),
    (r"ghp_[A-Za-z0-9]{20,}", "possible GitHub token"),
    (r"AKIA[0-9A-Z]{16}", "possible AWS key"),
    (r"-----BEGIN (RSA |EC )?PRIVATE KEY-----", "private key"),
    (r"adsbygoogle|googletagmanager|google-analytics|doubleclick", "ad/tracker code"),
    (r"password\s*[:=]\s*['\"][^'\"]{4,}['\"]", "hardcoded password"),
]
skip_dirs = {"screenshots", ".git"}
hits = []
for p in ROOT.rglob("*"):
    if p.is_dir() or any(part in skip_dirs for part in p.parts):
        continue
    if p.suffix.lower() in {".png", ".jpg", ".pdf", ".zip"}:
        continue
    try:
        text = p.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        continue
    for pat, label in PATTERNS:
        if label == "ad/tracker code" and p.name in {"check.py", "run-tests.js"}:
            continue  # scanner/test pattern definitions themselves
        if re.search(pat, text, re.I):
            hits.append(f"{p.relative_to(ROOT)}: {label}")
if hits:
    print("FAIL - scan hits:")
    print("\n".join(hits))
    sys.exit(1)
print("OK - no secrets, ads or trackers found")
