import { SegmentedControl as SegmentedControlRoot, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { type ReactNode, useId } from "react";

import { clsx } from "clsx";

// berberine `kit_components.base`: one closed SegmentedControl on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). One of
// 2 to 5 short options is always on. The props are ours (`ui_sdk.surface`).

export interface SegmentedControlOption<Value extends string = string> {
  value: Value;
  label: string;
  /** An icon before the label. */
  icon?: ReactNode;
  disabled?: boolean | undefined;
}

export interface SegmentedControlProps<Value extends string = string> {
  /** The label. It is also the accessible name of the group. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  options: readonly SegmentedControlOption<Value>[];
  value: Value;
  /** Runs when a person chooses another option. */
  onValueChange: (value: Value) => void;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/**
 * Two to five short options in one bar, with one always on, such as a view.
 * @match-words segmented control, view switcher, option bar, button group choice
 * @match-rule role=group,radiogroup + hasChild=button
 * @program later: programs.controls
 */
function SegmentedControl<Value extends string>({ label, hideLabel = false, options, value, onValueChange, disabled = false, className }: SegmentedControlProps<Value>) {
  const labelId = useId();
  return (
    <div className={clsx("flex min-w-0 flex-col gap-1", className)} data-brne="segmented-control">
      <span id={labelId} className={hideLabel ? "sr-only" : clsx("text-[11px] text-muted-foreground", disabled && "opacity-45")}>{label}</span>
      <SegmentedControlRoot<Value>
        aria-labelledby={labelId}
        value={value}
        onValueChange={(next) => { if (next !== null) onValueChange(next); }}
        disabled={disabled}
        className="relative flex h-8 w-full min-w-0 items-stretch rounded-md border border-input brne-well p-[2px]"
      >
        <SegmentedControlIndicator
          className={clsx(
            "absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width)",
            "rounded-sm border border-input bg-card brne-raised opacity-0 data-visible:opacity-100 data-visible:transition-[left,width] data-visible:duration-150 motion-reduce:transition-none",
          )}
        />
        {options.map((option) => (
          <SegmentedControlItem
            key={option.value}
            value={option.value}
            disabled={option.disabled === true}
            className={clsx(
              "relative inline-flex min-w-0 flex-auto items-center justify-center gap-1 rounded-sm px-1 text-xs font-semibold text-muted-foreground transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0",
              "hover:text-foreground data-checked:text-foreground data-disabled:cursor-not-allowed data-disabled:opacity-45",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-[3px] has-focus-visible:outline-focus focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
            )}
            data-brne="segmented-control-item"
          >
            {option.icon}
            <span className="min-w-0 truncate">{option.label}</span>
          </SegmentedControlItem>
        ))}
      </SegmentedControlRoot>
    </div>
  );
}

export { SegmentedControl };
