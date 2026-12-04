#!/usr/bin/env python3
"""Make a scratch take of one scene with macOS `say`, one file for each sentence, joined with fixed gaps.

Usage: python3 scripts/scratch_take.py <scene> [--rate 165]
Reads the `## <scene>` block of ../narration.md. Writes the take to the media folder
(takes/scratch/<scene>-say-vN.wav, a new N each run, never over an old take), copies it to
public/audio/<scene>.wav, and writes the sentence starts to src/beats.json and the length to
src/durations.json. The sentence starts are exact, because each sentence is its own file.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
MEDIA = Path.home() / "kyaloon-media/explainer-widget-await-2026-12-04/takes/scratch"
LEAD, TAIL, SENTENCE_GAP, PARAGRAPH_GAP = 0.6, 1.0, 0.35, 0.7
RATE = int(sys.argv[sys.argv.index("--rate") + 1]) if "--rate" in sys.argv else 165


def block(scene):
    text = (HERE.parent / "narration.md").read_text()
    m = re.search(rf"^## {scene}\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not m:
        sys.exit(f"no scene {scene}")
    return [re.split(r"(?<=[.!?])\s+", p.strip()) for p in m.group(1).strip().split("\n\n")]


def length(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout
    return float(out)


def silence(path, seconds):
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{seconds}", str(path)], check=True)


def main():
    scene = sys.argv[1]
    MEDIA.mkdir(parents=True, exist_ok=True)
    n = 1
    while (MEDIA / f"{scene}-say-v{n}.wav").exists():
        n += 1
    take = MEDIA / f"{scene}-say-v{n}.wav"
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        parts, starts, t = [], [], LEAD
        lead = tmp / "lead.wav"; silence(lead, LEAD); parts.append(lead)
        gaps = {}
        for pi, para in enumerate(block(scene)):
            for si, sentence in enumerate(para):
                aiff, wav = tmp / f"{pi}_{si}.aiff", tmp / f"{pi}_{si}.wav"
                subprocess.run(["say", "-v", "Samantha", "-r", str(RATE), "-o", str(aiff), sentence], check=True)
                subprocess.run(["ffmpeg", "-v", "error", "-i", str(aiff), "-ar", "48000", "-ac", "2", str(wav)], check=True)
                starts.append(round(t, 3)); parts.append(wav); t += length(wav)
                last = si == len(para) - 1
                gap = PARAGRAPH_GAP if last else SENTENCE_GAP
                if gap not in gaps:
                    gaps[gap] = tmp / f"gap{gap}.wav"; silence(gaps[gap], gap)
                parts.append(gaps[gap]); t += gap
        tail = tmp / "tail.wav"; silence(tail, TAIL); parts.append(tail)
        listing = tmp / "list.txt"
        listing.write_text("".join(f"file '{p}'\n" for p in parts))
        subprocess.run(["ffmpeg", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", str(take)], check=True)
    total = round(length(take), 3)
    audio = HERE / "public/audio"; audio.mkdir(parents=True, exist_ok=True)
    (audio / f"{scene}.wav").write_bytes(take.read_bytes())
    for name, value in (("beats.json", {"source": take.name, "sentences": starts}), ("durations.json", total)):
        path = HERE / "src" / name
        data = json.loads(path.read_text()) if path.exists() else {}
        data[scene] = value
        path.write_text(json.dumps(data, indent=1) + "\n")
    print(f"{take} {total} s, {len(starts)} sentences")


main()
