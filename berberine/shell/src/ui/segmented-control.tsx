import { SegmentedControl as SegmentedControlRoot, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { type ReactNode, useId } from "react";

import { clsx } from "clsx";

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
    <div className={clsx("brne-labels max-w-(--brne-tabs-most,none) min-w-0 gap-(--brne-field-gap,--spacing(1))", className)} data-brne="segmented-control">
      <span id={labelId} className={hideLabel ? "sr-only" : clsx("brne-text-label text-muted-foreground", disabled && "opacity-(--brne-fade,45%)")}>{label}</span>
      <SegmentedControlRoot<Value>
        aria-labelledby={labelId}
        value={value}
        onValueChange={(next) => { if (next !== null) onValueChange(next); }}
        disabled={disabled}
        className="relative flex h-(--brne-tabs-height,max(30px,--spacing(8))) w-full min-w-0 items-stretch gap-(--brne-tabs-gap,0px) rounded-md brne-track p-[2px]"
      >
        <SegmentedControlIndicator
          data-chosen=""
          data-disabled={disabled || options.some((option) => option.value === value && option.disabled === true) ? "" : undefined}
          className={clsx(
            "absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width)",
            "rounded-sm brne-choice opacity-0 data-visible:opacity-100 data-visible:transition-[left,width] motion-reduce:transition-none",
          )}
        />
        {options.map((option) => (
          <SegmentedControlItem
            key={option.value}
            value={option.value}
            disabled={option.disabled === true}
            className={clsx(
              "relative inline-flex min-w-[24px] flex-auto items-center justify-center gap-1 rounded-sm px-(--brne-tabs-segment,--spacing(1)) brne-text-control-small brne-choice-label transition-colors [&_svg]:size-(--brne-icon-small,--spacing(3.5)) [&_svg]:shrink-0",
              "data-disabled:cursor-not-allowed data-disabled:opacity-(--brne-fade,45%)",
              "has-focus-visible:outline-(length:--brne-focus-width,2px) has-focus-visible:-outline-offset-(--brne-focus-width,2px) has-focus-visible:outline-focus focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus",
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
