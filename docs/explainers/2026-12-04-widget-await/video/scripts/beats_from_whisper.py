#!/usr/bin/env python3
"""Real takes into the project: wav files, durations.json, and beats.json from the Whisper word timings.

Usage: python3 scripts/beats_from_whisper.py
For each block file NN_<scene>.txt of the media folder:
  * converts takes/NN_<scene>.ogg to 48 kHz stereo wav in audio-final/<scene>.wav (a new file, never over the take),
    and copies it to public/audio/<scene>.wav;
  * durations.json[scene] = ffprobe length of that wav (the scene is exactly as long as its take);
  * aligns the block words with takes/whisper/NN_<scene>.json words (difflib on normalized tokens, digits spelled),
    so each block word gets the start time of its matched Whisper word, or the next matched one;
  * beats.json[scene] = {source, sentences: start of each sentence, words: [[block word, start], ...]}.
Prints the share of block words that matched, and the sentences whose start had no direct match.
"""
import difflib
import json
import re
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
MEDIA = Path.home() / "kyaloon-media/explainer-widget-await-2026-12-04"
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
SOUNDS = {"epic": "epoch", "right": "write", "weight": "wait", "clodcode": "claude", "changelog": "change"}


def spell(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("" if n % 10 == 0 else " " + ONES[n % 10])
    if n < 1000:
        return ONES[n // 100] + " hundred" + ("" if n % 100 == 0 else " " + spell(n % 100))
    return spell(n // 1000) + " thousand" + ("" if n % 1000 == 0 else " " + spell(n % 1000))


def norm_tokens(word):
    w = word.lower().replace("-", " ").replace(",", "")
    w = re.sub(r"(\d+)", lambda m: " " + spell(int(m.group(1))) + " ", w)
    out = []
    for t in re.findall(r"[a-z0-9']+", w):
        t = t.replace("'", "")
        out.append(SOUNDS.get(t, t))
    return out


def sentences(block):
    return [s for p in block.strip().split("\n\n") for s in re.split(r"(?<=[.!?])\s+", p.strip()) if s]


def length(path):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True).stdout)


def main():
    beats, durations = {}, {}
    (MEDIA / "audio-final").mkdir(exist_ok=True)
    (HERE / "public/audio").mkdir(parents=True, exist_ok=True)
    for block_file in sorted((MEDIA / "blocks").glob("[0-9][0-9]_*.txt")):
        stem = block_file.stem
        scene = stem[3:]
        take = MEDIA / "takes" / f"{stem}.ogg"
        wav = MEDIA / "audio-final" / f"{scene}.wav"
        if not wav.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-i", str(take), "-ar", "48000", "-ac", "2", str(wav)], check=True)
        shutil.copyfile(wav, HERE / "public/audio" / f"{scene}.wav")
        durations[scene] = round(length(wav), 3)
        heard = [w for seg in json.loads((MEDIA / "takes/whisper" / f"{stem}.json").read_text())["segments"] for w in seg["words"]]
        h_tok, h_time = [], []
        for w in heard:
            toks = norm_tokens(w["word"])
            for k, t in enumerate(toks):
                h_tok.append(t)
                h_time.append(w["start"] + (w["end"] - w["start"]) * k / max(len(toks), 1))
        words, b_tok, b_owner = [], [], []
        sents = sentences(block_file.read_text())
        sent_first = []
        for s in sents:
            sent_first.append(len(words))
            for raw in s.split():
                toks = norm_tokens(raw) or [""]
                for t in toks:
                    b_tok.append(t)
                    b_owner.append(len(words))
                words.append(raw)
        times = [None] * len(b_tok)
        for a, b, size in difflib.SequenceMatcher(None, b_tok, h_tok, autojunk=False).get_matching_blocks():
            for k in range(size):
                times[a + k] = h_time[b + k]
        matched = sum(t is not None for t in times)
        nxt = durations[scene]
        for i in range(len(times) - 1, -1, -1):
            if times[i] is None:
                times[i] = nxt
            nxt = times[i]
        word_time = [None] * len(words)
        for tok_i, owner in enumerate(b_owner):
            if word_time[owner] is None:
                word_time[owner] = round(times[tok_i], 3)
        starts = [word_time[i] for i in sent_first]
        beats[scene] = {"source": take.name, "sentences": starts, "words": [[w, t] for w, t in zip(words, word_time)]}
        unordered = [i for i in range(1, len(starts)) if starts[i] < starts[i - 1]]
        print(f"{scene}: {len(sents)} sentences, {matched}/{len(b_tok)} tokens matched, {durations[scene]} s" + (f" ORDER {unordered}" if unordered else ""))
    (HERE / "src/beats.json").write_text(json.dumps(beats, indent=1) + "\n")
    (HERE / "src/durations.json").write_text(json.dumps(durations, indent=1) + "\n")
    print("total", round(sum(durations.values()), 1), "s")


main()
