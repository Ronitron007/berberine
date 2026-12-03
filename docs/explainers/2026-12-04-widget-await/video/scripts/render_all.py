#!/usr/bin/env python3
"""Render each scene at 1080p into the media folder render/scenes/NN_<scene>-v1.mp4. A scene with a file there is
skipped, so a render is never replaced. Usage: python3 scripts/render_all.py [max_seconds]"""
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
MEDIA = Path.home() / "kyaloon-media/explainer-widget-await-2026-12-04"
OUT = MEDIA / "render/scenes"
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 1e9
start = time.time()
OUT.mkdir(parents=True, exist_ok=True)
for block in sorted((MEDIA / "blocks").glob("[0-9][0-9]_*.txt")):
    if time.time() - start > budget:
        print("budget reached"); break
    target = OUT / f"{block.stem}-v1.mp4"
    if target.exists():
        continue
    scene = block.stem[3:]
    r = subprocess.run(["npx", "remotion", "render", scene.replace("_", "-"), str(target)], cwd=HERE, capture_output=True, text=True)
    print(scene, "ok" if r.returncode == 0 else "FAILED\n" + r.stderr[-800:], flush=True)
