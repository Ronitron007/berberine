import { announce } from "@ui-sdk/core";
import { Button as ButtonRoot } from "@ui-sdk/react/button";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.frame`: one closed PrevNext on the Button of @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`),
// for the days, the moves, or the marks of a page. The props are ours (`ui_sdk.surface`).

export interface PrevNextProps {
  /** What the buttons go through, such as "Day" or "Move". A screen reader reads it. It does not show. */
  label: string;
  /** Where the page is now, such as "3 / 12" or "Tue 4 Nov". It shows between the buttons, in one line. */
  position: string;
  /** Goes one back. Give undefined at the first one: the button is then off. */
  onPrevious: (() => void) | undefined;
  /** Goes one on. Give undefined at the last one: the button is then off. */
  onNext: (() => void) | undefined;
  /** The name of the back button, such as "Previous day". The default is "Previous". */
  previousLabel?: string;
  /** The name of the other button, such as "Next day". The default is "Next". */
  nextLabel?: string;
  /** Adds a button that jumps back to now, such as to today or to the last move. */
  onNow?: () => void;
  /** The text of that button, such as "Today". The default is "Now". */
  nowLabel?: string;
  /** The page is at now, so that button is off. */
  atNow?: boolean;
  /** Turns off each button, such as while the next day loads. A button keeps the focus while it is off. */
  disabled?: boolean;
  /** Layout classes, such as a width. With more width, the position takes it. */
  className?: string;
}

/**
 * Buttons to the one before and the one after, such as for days or chess moves.
 * @match-words previous next, pager, back forward, step through
 * @match-none it is two plain buttons; their meaning is in the labels and handlers.
 * @program later: programs.controls
 */
function PrevNext({ label, position, onPrevious, onNext, previousLabel = "Previous", nextLabel = "Next", onNow, nowLabel = "Now", atNow = false, disabled = false, className }: PrevNextProps) {
  // A screen reader hears the new position after a press, also when the page gets it later from the host.
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current) announce(position);
    pressed.current = false;
  }, [position]);
  const press = (go: (() => void) | undefined) => {
    pressed.current = true;
    go?.();
  };
  const step = (name: string, go: (() => void) | undefined, icon: ReactNode) => (
    <Tooltip text={name}>
      <ButtonRoot
        disabled={disabled || go === undefined}
        focusableWhenDisabled
        onClick={() => { press(go); }}
        render={<Button variant="outline" size="icon-sm" />}
      >
        {icon}
      </ButtonRoot>
    </Tooltip>
  );
  return (
    <div role="group" aria-label={label} className={clsx("inline-flex max-w-full min-w-0 items-center gap-1.5", className)} data-brne="prev-next">
      {step(previousLabel, onPrevious, <ChevronLeftIcon aria-hidden="true" />)}
      <span className="min-w-12 flex-1 truncate text-center text-xs tabular-nums" data-brne="prev-next-position">{position}</span>
      {step(nextLabel, onNext, <ChevronRightIcon aria-hidden="true" />)}
      {onNow === undefined ? null : (
        <ButtonRoot disabled={disabled || atNow} focusableWhenDisabled onClick={() => { press(onNow); }} render={<Button variant="outline" size="sm" />} data-brne="prev-next-now">{nowLabel}</ButtonRoot>
      )}
    </div>
  );
}

export { PrevNext };
