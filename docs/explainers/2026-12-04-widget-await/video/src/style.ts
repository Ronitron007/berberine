// Tokens from ../style.md. One color per concept. A color never changes its meaning.
import { loadFont as loadMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as loadSans } from "@remotion/google-fonts/IBMPlexSans";
import { Easing } from "remotion";

const sans = loadSans("normal", { weights: ["400", "500", "600"], subsets: ["latin"] });
const mono = loadMono("normal", { weights: ["400", "500", "600"], subsets: ["latin"] });

export const FONT = { sans: sans.fontFamily, mono: mono.fontFamily } as const;

export const COLOR = {
  paper: "#F4F1EA",
  panel: "#FFFFFF",
  ink: "#1B1F24",
  muted: "#6B6F76",
  rule: "#D9D4C7",
  page: "#0F766E",
  host: "#3730A3",
  log: "#B45309",
  call: "#15803D",
  agent: "#9D174D",
  mcp: "#1D4ED8",
  fault: "#DC2626",
} as const;

export type Concept = keyof typeof COLOR;

// px at 1920x1080. Drafts render with --scale, so sizes stay in 1080p units.
export const TYPE = { title: 54, body: 34, code: 30, source: 22 } as const;

export const LAYOUT = { width: 1920, height: 1080, fps: 30, margin: 96 } as const;

export const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
export const MOVE_FRAMES = 18;
export const RISE_PX = 24;

/** A color at an alpha, for the 18% background of a lit field. */
export const tint = (hex: string, alpha = 0.18): string =>
  `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
