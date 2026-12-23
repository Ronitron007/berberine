import { useId } from "react";
import { Slider as SliderRoot, SliderControl, SliderIndicator, SliderThumb, SliderTrack, SliderValue } from "@ui-sdk/react/slider";

import { clsx } from "clsx";

import { useGesture } from "./slider-gesture.ts";

export interface SliderProps {
  /** The visible label. It is also the accessible name of the thumb. */
  label: string;
  min: number;
  max: number;
  /** How far one step moves, from `min`. The default is 1. */
  step?: number;
  /** The value. `null` shows `min`. */
  value: number | null;
  /** Runs one time when a person commits a new value. */
  onValueCommit: (value: number) => void;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/**
 * A thumb on a track, to choose a number by its place and not by its exact value.
 * @match-words slider, range slider, volume slider, drag thumb
 * @match-rule tag=input + type=range
 * @match-rule tag=input + role=slider
 * @program Slider
 */
function Slider({ label, min, max, step = 1, value, onValueCommit, disabled = false, className }: SliderProps) {
  const labelId = useId();
  const { moving, move, ends } = useGesture();
  const base = value ?? min;
  return (
    <SliderRoot<number>
      value={moving ?? base}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(next) => { move(next === base ? null : next); }}
      onValueCommit={(next) => {
        move(null);
        onValueCommit(next);
      }}
      {...ends}
      className={clsx("flex min-w-0 flex-col gap-1 data-disabled:opacity-45", className)}
      data-brne="slider"
    >
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span id={labelId} className="truncate">{label}</span>
        <SliderValue className="tabular-nums text-foreground" data-brne="slider-value" />
      </div>
      <SliderControl className="flex h-6 w-full cursor-pointer items-center data-disabled:cursor-not-allowed">
        <SliderTrack className="h-2 w-full grow rounded-sm border border-input brne-well">
          <SliderIndicator className="rounded-sm bg-primary" />
          <SliderThumb
            aria-labelledby={labelId}
            className="block size-4 rounded-full border border-thumb-border bg-foreground brne-raised transition-all outline-none has-focus-visible:outline-2 has-focus-visible:outline-offset-[3px] has-focus-visible:outline-focus"
            data-brne="slider-thumb"
          />
        </SliderTrack>
      </SliderControl>
    </SliderRoot>
  );
}

export { Slider };
