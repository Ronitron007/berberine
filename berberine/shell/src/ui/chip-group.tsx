import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { useId } from "react";

import { clsx } from "clsx";

// berberine `kit_components.base`: one closed ChipGroup on the ToggleGroup of @ui-sdk/react 0.1.0-beta.20
// (`ui_sdk.version`). The chips wrap to more lines, and none, one, or many are on. When exactly one is always on, use
// the SegmentedControl. The props are ours (`ui_sdk.surface`).

export interface ChipOption<Value extends string = string> {
  value: Value;
  label: string;
  /** A number after the label, such as the items that match. */
  count?: number;
  /** A CSS colour for a small square before the label. */
  color?: string;
  disabled?: boolean | undefined;
}

export interface ChipGroupProps<Value extends string = string> {
  /** The label. It is also the accessible name of the group. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  options: readonly ChipOption<Value>[];
  /** The values that are on. */
  value: readonly Value[];
  onValueChange: (value: Value[]) => void;
  /** With `false`, a press on one chip turns the others off. */
  multiple?: boolean;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/**
 * A few short choices as chips, with none, one, or many on, such as filters.
 * @match-words chips, filter chips, tag choices, multi select chips
 * @match-none no tag, role, or type marks a chip; chips are plain buttons or spans with no fixed role.
 * @program later: programs.controls
 */
function ChipGroup<Value extends string>({ label, hideLabel = false, options, value, onValueChange, multiple = true, disabled = false, className }: ChipGroupProps<Value>) {
  const labelId = useId();
  return (
    <div className={clsx("flex min-w-0 flex-col gap-1", className)} data-brne="chip-group">
      <span id={labelId} className={hideLabel ? "sr-only" : clsx("text-[11px] text-muted-foreground", disabled && "opacity-45")}>{label}</span>
      <ToggleGroup<Value>
        aria-labelledby={labelId}
        value={[...value]}
        onValueChange={(next) => { onValueChange([...next]); }}
        multiple={multiple}
        disabled={disabled}
        className="flex min-w-0 flex-wrap gap-1.5"
      >
        {options.map((option) => (
          <Toggle
            key={option.value}
            value={option.value}
            disabled={option.disabled === true}
            className={clsx(
              "group inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-sm border border-input bg-card px-2.5 text-[11px] font-semibold transition-all",
              "hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
              "data-pressed:border-primary-border data-pressed:bg-primary data-pressed:text-primary-foreground data-disabled:pointer-events-none data-disabled:opacity-45",
            )}
            data-brne="chip"
          >
            {option.color === undefined ? null : <span aria-hidden="true" className="size-2 shrink-0 rounded-xs group-data-pressed:outline group-data-pressed:outline-primary-foreground" style={{ backgroundColor: option.color }} />}
            <span className="min-w-0 truncate">{option.label}</span>
            {option.count === undefined ? null : <span className="font-normal tabular-nums opacity-70">{option.count}</span>}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}

export { ChipGroup };
