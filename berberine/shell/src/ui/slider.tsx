import { useId, useRef, useState } from "react";
import { Slider as SliderRoot, SliderControl, SliderIndicator, SliderThumb, SliderTrack, SliderValue } from "@ui-sdk/react/slider";

import { clsx } from "clsx";

// berberine `ui_sdk.controls`: one closed Slider on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`), with one thumb.
// The props are ours, and no UI SDK part, prop, or change detail goes out (`ui_sdk.surface`). The classes use the token
// map of page.css (`ui_sdk.theme`). The keys and the pointer are those of UI SDK. While the thumb moves, the part shows
// the moving value until the gesture ends. `onValueCommit` runs one time for each commit of UI SDK: the end of a drag, the release of a key,
// or an adjust of a screen reader (`ui_sdk.value`). It never runs at each move.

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

function Slider({ label, min, max, step = 1, value, onValueCommit, disabled = false, className }: SliderProps) {
  const labelId = useId();
  // The value while the thumb moves. UI SDK commits only a gesture that ends on another value than its start
  // (`slider_stuck_moving` of the review of #250). Thus the moving value also ends when it comes back to `value`, and
  // at the end of each gesture: a key up, a pointer up or cancel, or a blur. That end waits for the handlers of UI SDK,
  // which listen on the document, so a commit comes first and the part never shows the old value in between. Each move
  // counts in `moves`. A deferred end clears the moving value only when no move came after its gesture ended, so the
  // end of one gesture never clears the moving value of the next one.
  const [moving, setMoving] = useState<number | null>(null);
  const moves = useRef(0);
  const base = value ?? min;
  const endGesture = () => {
    const ended = moves.current;
    setTimeout(() => {
      if (moves.current === ended) setMoving(null);
    }, 0);
  };
  return (
    <SliderRoot<number>
      value={moving ?? base}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(next) => {
        moves.current += 1;
        setMoving(next === base ? null : next);
      }}
      onValueCommit={(next) => {
        setMoving(null);
        onValueCommit(next);
      }}
      onKeyUp={endGesture}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onBlur={endGesture}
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
