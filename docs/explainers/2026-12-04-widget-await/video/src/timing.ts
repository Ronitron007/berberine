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
