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
      className={clsx("flex min-w-0 flex-col gap-(--brne-field-gap,--spacing(1)) data-disabled:opacity-(--brne-fade,45%)", className)}
      data-brne="slider"
    >
      <div className="flex items-center justify-between gap-2 brne-text-label">
        <span id={labelId} className="truncate text-muted-foreground">{label}</span>
        <SliderValue className="tabular-nums" data-brne="slider-value" />
      </div>
      <SliderControl className="flex h-[max(--spacing(6),24px,var(--brne-slider-thumb-height,0px))] w-full cursor-pointer items-center data-disabled:cursor-not-allowed">
        <SliderTrack className="h-(--brne-slider-track,--spacing(2)) min-h-[calc(var(--brne-line,0px)*2+2px)] w-full grow rounded-sm brne-track">
          <SliderIndicator className="rounded-sm brne-meter" />
          <SliderThumb
            aria-labelledby={labelId}
            className="block h-(--brne-slider-thumb-height,--spacing(4)) w-(--brne-slider-thumb-width,--spacing(4)) min-w-[calc(var(--brne-line,0px)*2+4px)] rounded-knob brne-thumb brne-handle transition-all has-focus-visible:outline-(length:--brne-focus-width,2px) has-focus-visible:outline-offset-(--brne-focus-gap,3px) has-focus-visible:outline-focus"
            data-brne="slider-thumb"
          />
        </SliderTrack>
      </SliderControl>
    </SliderRoot>
  );
}

export { Slider };
