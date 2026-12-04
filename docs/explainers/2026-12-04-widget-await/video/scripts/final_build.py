#!/usr/bin/env python3
"""Join the scene renders in order and mux them with the joined takes.

Usage: python3 scripts/final_build.py [version]
* checks that each render/scenes/NN_<scene>-v1.mp4 lasts as long as audio-final/<scene>.wav, within one frame;
* joins the video streams (no re-encode) and the takes (wav) in block order;
* writes explainer-widget-await-2026-12-04-v<version>.mp4 in the media folder, never over an older file.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

MEDIA = Path.home() / "kyaloon-media/explainer-widget-await-2026-12-04"
FPS = 30
version = sys.argv[1] if len(sys.argv) > 1 else "1"
out = MEDIA / f"explainer-widget-await-2026-12-04-v{version}.mp4"
if out.exists():
    sys.exit(f"{out} exists; pass a new version")


def probe(path, stream=None):
    args = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]
    if stream:
        args = ["ffprobe", "-v", "error", "-select_streams", stream, "-show_entries", "stream=duration", "-of", "csv=p=0", str(path)]
    return float(subprocess.run(args, capture_output=True, text=True, check=True).stdout.strip())


videos, audios, bad = [], [], []
for block in sorted((MEDIA / "blocks").glob("[0-9][0-9]_*.txt")):
    scene = block.stem[3:]
    # The newest render of the scene: the highest -vN suffix.
    v = max((MEDIA / "render/scenes").glob(f"{block.stem}-v*.mp4"), key=lambda p: int(p.stem.rsplit("-v", 1)[1]))
    a = MEDIA / "audio-final" / f"{scene}.wav"
    dv, da = probe(v, "v:0"), probe(a)
    if abs(dv - da) > 1 / FPS + 1e-6:
        bad.append((scene, round(dv, 3), round(da, 3)))
    videos.append((v, dv))
    audios.append((a, dv))
print("scenes off by more than one frame:", bad or "none")
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    # Each take is padded with silence to the length of its scene video (whole frames), so the audio never drifts.
    padded = []
    for i, (a, dv) in enumerate(audios):
        pa = tmp / f"a{i:02d}.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(a), "-af", "apad", "-t", f"{dv:.6f}", "-ar", "48000", "-ac", "2", str(pa)], check=True)
        padded.append(pa)
    (tmp / "v.txt").write_text("".join(f"file '{p}'\n" for p, _ in videos))
    (tmp / "a.txt").write_text("".join(f"file '{p}'\n" for p in padded))
    subprocess.run(["ffmpeg", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(tmp / "v.txt"), "-an", "-c", "copy", str(tmp / "v.mp4")], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(tmp / "a.txt"), "-c", "copy", str(tmp / "a.wav")], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(tmp / "v.mp4"), "-i", str(tmp / "a.wav"), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", str(out)], check=True)
print(out, round(probe(out), 3), "s; video", round(probe(out, "v:0"), 3), "audio", round(probe(out, "a:0"), 3), "; takes total", round(sum(probe(a) for a, _ in audios), 3), "s")
