// durations.json and beats.json come from the takes (scripts/scratch_take.py for scratch takes).
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import beatsJson from "./beats.json";
import durationsJson from "./durations.json";
import { EASE, MOVE_FRAMES } from "./style";

const durations: Record<string, number> = durationsJson;
const beats = beatsJson as Record<string, { source: string; sentences: number[] } | undefined>;

const FALLBACK_SECONDS = 10;

export const sceneFrames = (scene: string, fps: number): number => Math.ceil((durations[scene] ?? FALLBACK_SECONDS) * fps);

/** Start (s) of sentence i of the take. Past the last sentence it adds 2 s per index, so a stray index never crashes. */
export const beatSeconds = (scene: string, i: number): number => {
  const list = beats[scene]?.sentences ?? [];
  if (i < list.length) return list[i];
  return (list[list.length - 1] ?? 0) + (i - list.length + 1) * 2;
};

/** 0 before sentence i starts, then eases to 1 over MOVE_FRAMES (plus an offset in frames). */
export const useBeat = (scene: string, i: number, offsetFrames = 0): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const start = beatSeconds(scene, i) * fps + offsetFrames;
  return interpolate(frame, [start, start + MOVE_FRAMES], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
};

/** True from the start of sentence `from` until the start of sentence `until` (exclusive). */
export const useBetween = (scene: string, from: number, until: number): boolean => {
  const t = useCurrentFrame() / useVideoConfig().fps;
  return t >= beatSeconds(scene, from) && t < beatSeconds(scene, until);
};

const words = (scene: string): [string, number][] =>
  ((beatsJson as unknown as Record<string, { words?: [string, number][] } | undefined>)[scene]?.words ?? []);

const normWord = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Start (s) of the first occurrence of `phrase` (block words, case and punctuation ignored) at or after sentence
 * `fromSentence`. Throws when the phrase is not in the block, so a typo fails the render instead of drifting.
 */
export const phraseSeconds = (scene: string, phrase: string, fromSentence = 0): number => {
  const list = words(scene);
  const want = phrase.split(/\s+/).map(normWord).filter(Boolean);
  const from = beatSeconds(scene, fromSentence);
  for (let i = 0; i + want.length <= list.length; i += 1) {
    if (list[i][1] < from - 0.001) continue;
    if (want.every((w, k) => normWord(list[i + k][0]) === w)) return list[i][1];
  }
  if (list.length === 0) return from;
  throw new Error(`phrase "${phrase}" not in scene ${scene} from sentence ${fromSentence}`);
};

/** Like useBeat, but starts at a phrase of the take. */
export const usePhrase = (scene: string, phrase: string, fromSentence = 0, offsetFrames = 0): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const start = phraseSeconds(scene, phrase, fromSentence) * fps + offsetFrames;
  return interpolate(frame, [start, start + MOVE_FRAMES], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
};

/** Seconds of the scene now. */
export const useNow = (): number => useCurrentFrame() / useVideoConfig().fps;
