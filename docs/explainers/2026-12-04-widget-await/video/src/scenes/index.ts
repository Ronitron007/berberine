import React from "react";
import { TheTimeline } from "./TheTimeline";

/** One component per scene name of script.md. Only the pilot exists until the real takes arrive. */
export const SCENES: Record<string, React.FC> = {
  the_timeline: TheTimeline,
};

export const SCENE_ORDER: string[] = Object.keys(SCENES);
