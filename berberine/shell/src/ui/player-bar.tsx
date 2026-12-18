import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { LoaderCircleIcon, PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { clockText } from "./clock-text.ts";
import { useGesture } from "./slider-gesture.ts";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.content`: one closed PlayerBar on the Slider of @ui-sdk/react 0.1.0-beta.20
// (`ui_sdk.version`). The props are ours (`ui_sdk.surface`).

export interface PlayerBarProps {
  /** What plays, such as "Morning news". A screen reader reads it. It does not show. */
  label: string;
  /** Whether it plays now. The bar plays nothing itself: set it after `onPlayingChange`, and to false at the end of the sound. */
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  /** Where it is now, in seconds. Give each new position, also while a person drags: the thumb stays with the pointer. */
  position: number;
  /** The whole length in seconds. With null, or with the NaN or Infinity of an audio element, the length is unknown and nobody can drag. */
  duration: number | null;
  /**
   * Runs one time for each jump, with the new position in seconds: at the end of a drag, at the release of an arrow key, and
   * on a skip button. It does not run while the thumb moves. Set `position` then: with no answer in 1.5 seconds, the thumb
   * goes back.
   */
  onSeek: (position: number) => void;
  /** How many seconds the two skip buttons jump. The default is 10. */
  skip?: number;
  /** The sound waits for data. The play button shows that, and it still works. */
  waiting?: boolean;
  /** The speed now. The default is 1. It shows only with `onSpeedChange`. */
  speed?: number;
  /** Adds a button with the speed. A press on it gives the next one of `speeds`, and after the last one the first. */
  onSpeedChange?: (speed: number) => void;
  /** The speeds in the order of the presses. The default is 1, 1.25, 1.5, 2, and 0.75. */
  speeds?: readonly number[];
  /** Turns off the whole bar, such as while there is no sound. */
  disabled?: boolean;
  /** Layout classes, such as a margin. It takes the width of its parent, in one row or in two. */
  className?: string;
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
/** How long the thumb waits for the parent after a jump, in ms (`ui_sdk.value`). */
const WAIT = 1500;

/**
 * The place that the bar shows: the place of the thumb that a person holds, then the new place until the parent is there
 * too, and else the place of the parent.
 */
function useSeek(position: number, length: number | null, onSeek: (position: number) => void) {
  const { moving, move, hold, ends } = useGesture();
  const [jump, setJump] = useState<{ to: number; from: number; length: number | null } | null>(null);
  // An old position can still come after the jump. It is nearer to the old place than to the new one. Another length is
  // another sound.
  if (jump !== null && (jump.length !== length || Math.abs(position - jump.to) <= Math.abs(position - jump.from))) setJump(null);
  useEffect(() => {
    if (jump === null) return;
    const timer = setTimeout(() => { setJump(null); }, WAIT);
    return () => { clearTimeout(timer); };
  }, [jump]);
  const shown = moving ?? jump?.to ?? position;
  const seek = (to: number) => {
    move(null);
    setJump({ to, from: position, length });
    onSeek(to);
  };
  return { shown, seek, move, hold, ends };
}

interface ScrubberProps extends ReturnType<typeof useSeek> {
  length: number | null;
  skip: number;
  disabled: boolean;
}

/** The time that is gone, the track, and the time that is left. */
function Scrubber({ shown, seek, move, hold, ends, length, skip, disabled }: ScrubberProps) {
  const total = length === null ? "–" : clockText(Math.floor(length));
  const fixed = disabled || length === null || length === 0;
  const time = (text: string, widest: string, name: string) => (
    // The widest text holds the width, so the track does not jump. The thumb tells the time to a screen reader.
    <span aria-hidden={!fixed} data-widest={widest} className="shrink-0 text-[11px] tabular-nums text-muted-foreground before:invisible before:block before:h-0 before:content-[attr(data-widest)] last:text-end" data-brne={name}>{text}</span>
  );
  return (
    <div className={clsx("flex min-w-0 grow-999 basis-64 items-center gap-2.5", disabled && "opacity-45")}>
      {time(clockText(Math.floor(shown)), total, "player-bar-time")}
      <Slider<number>
        value={Math.min(shown, length ?? 0)}
        min={0}
        max={length === null || length === 0 ? 1 : length}
        step={length !== null && length < 30 ? 0.1 : 1}
        largeStep={skip}
        disabled={fixed}
        format={(at) => `${clockText(Math.floor(at))} of ${total}`}
        onValueChange={(next) => { move(next); }}
        onValueCommit={(next) => {
          // The length went away during a drag, such as for the next sound.
          if (fixed) move(null);
          else seek(next);
        }}
        {...ends}
        onPointerDown={(event) => {
          ends.onPointerDown();
          if (event.button === 0 && !fixed) hold(shown);
        }}
        className="min-w-0 flex-1"
        data-brne="player-bar-slider"
      >
        <SliderControl className="flex h-6 w-full cursor-pointer items-center data-disabled:cursor-default">
          <SliderTrack className="h-2 w-full rounded-sm border border-input brne-well">
            <SliderIndicator className="rounded-xs bg-primary" />
            {fixed ? null : (
              <SliderThumb
                aria-label="Position"
                className="h-4 w-2 rounded-xs border border-thumb-border bg-foreground brne-raised has-focus-visible:outline-2 has-focus-visible:outline-offset-[3px] has-focus-visible:outline-focus"
                data-brne="player-bar-thumb"
              />
            )}
          </SliderTrack>
        </SliderControl>
      </Slider>
      {time(length === null ? total : `−${clockText(Math.floor(length) - Math.floor(shown))}`, `−${total}`, "player-bar-left")}
    </div>
  );
}

/**
 * Play, skip, scrub, time, and speed for a sound or an animation that the page plays.
 * @match-words audio scrubber, media player, play pause bar, playback controls
 * @match-rule tag=audio
 * @match-rule tag=video
 * @program later: programs.controls
 */
function PlayerBar({ label, playing, onPlayingChange, position, duration, onSeek, skip = 10, waiting = false, speed = 1, onSpeedChange, speeds = SPEEDS, disabled = false, className }: PlayerBarProps) {
  const length = duration !== null && Number.isFinite(duration) ? Math.max(duration, 0) : null;
  const inside = (at: number) => Math.min(Math.max(Number.isNaN(at) ? 0 : at, 0), length ?? Infinity);
  const place = useSeek(inside(position), length, onSeek);

  const jumpBy = (seconds: number) => {
    const to = inside(place.shown + seconds);
    if (to !== place.shown) place.seek(to);
  };
  const skipButton = (seconds: number, name: string, icon: ReactNode) => (
    <Button variant="ghost" size="sm" disabled={disabled} aria-label={`${name} ${String(skip)} seconds`} onClick={() => { jumpBy(seconds); }} className={clsx("tabular-nums", seconds > 0 && "flex-row-reverse")}>
      {icon}{skip}
    </Button>
  );
  const rate = `${speed.toLocaleString()}×`;
  return (
    <div role="group" aria-label={label} className={clsx("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1", className)} data-brne="player-bar">
      <div className="flex grow items-center gap-1.5">
        <div className="flex-1" />
        {skipButton(-skip, "Back", <RotateCcwIcon aria-hidden="true" />)}
        <Tooltip text={playing ? "Pause" : "Play"}>
          <Button size="icon" disabled={disabled} aria-busy={waiting} onClick={() => { onPlayingChange(!playing); }} data-brne="player-bar-play">
            {waiting ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : playing ? <PauseIcon className="fill-current" aria-hidden="true" /> : <PlayIcon className="fill-current" aria-hidden="true" />}
          </Button>
        </Tooltip>
        {skipButton(skip, "Forward", <RotateCwIcon aria-hidden="true" />)}
        <div className="flex flex-1 justify-end">
          {onSpeedChange === undefined ? null : (
            <Button variant="ghost" size="sm" disabled={disabled} aria-label={`Speed ${rate}`} onClick={() => { onSpeedChange(speeds[(speeds.indexOf(speed) + 1) % speeds.length] ?? 1); }} className="tabular-nums" data-brne="player-bar-speed">{rate}</Button>
          )}
        </div>
      </div>
      <Scrubber {...place} length={length} skip={skip} disabled={disabled} />
    </div>
  );
}

export { PlayerBar };
