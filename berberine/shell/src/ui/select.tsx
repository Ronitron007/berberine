import { CheckIcon, ChevronDownIcon } from "lucide-react";
import {
  Select as SelectRoot,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";

import { clsx } from "clsx";
import { useSkinSize } from "./skin-size.ts";

/** One option of a Select. */
export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

export interface SelectProps {
  /** The visible label. It is also the accessible name of the trigger. */
  label: string;
  options: readonly SelectOption[];
  /** The selected value. `null`, or a value with no option, shows the placeholder. */
  value: string | null;
  /** Runs when a person chooses another option. It never gives `null`. */
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/**
 * A button that opens a list of options, for one choice.
 * @match-words dropdown, select menu, option list, choose one
 * @match-rule tag=select
 * @program Select
 */
function Select({ label, options, value, onValueChange, placeholder = "Select", disabled = false, className }: SelectProps) {
  const gap = useSkinSize("--brne-popup-gap", 4);
  return (
    <SelectRoot
      items={options.map((option) => ({ value: option.value, label: option.label, disabled: option.disabled === true }))}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      placeholder={placeholder}
      disabled={disabled}
    >
      <div className={clsx("brne-labels max-w-(--brne-field-most,none) min-w-0 gap-(--brne-field-gap,--spacing(1))", className)} data-brne="select">
        <SelectLabel className="brne-text-label text-muted-foreground data-disabled:opacity-(--brne-fade,45%)">{label}</SelectLabel>
        <SelectTrigger
          className={clsx(
            "flex h-(--brne-field-height,--spacing(8)) w-full min-w-0 items-center justify-between gap-2 rounded-md brne-well px-(--brne-field-side,--spacing(2.5)) brne-text-field whitespace-nowrap transition-all",
            "focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus",
            "data-placeholder:text-muted-foreground data-disabled:cursor-not-allowed data-disabled:opacity-(--brne-fade,45%)",
          )}
          data-brne="select-trigger"
        >
          <SelectValue className="min-w-0 truncate text-start" data-brne="select-value" />
          <ChevronDownIcon className="size-(--brne-icon-normal,--spacing(4)) shrink-0 text-muted-foreground" aria-hidden="true" />
        </SelectTrigger>
      </div>
      <SelectContent
        sideOffset={gap}
        collisionPadding={8}
        className="m-0 max-h-(--available-height) max-w-(--brne-menu-most,none) min-w-[max(var(--anchor-width),min(var(--brne-menu-least,0px),100vw-1rem))] overflow-x-hidden overflow-y-auto rounded-md brne-overlay brne-enter p-(--brne-menu-side,--spacing(1))"
        data-brne="select-content"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            label={option.label}
            disabled={option.disabled === true}
            className="brne-tick relative flex w-full cursor-default items-center gap-2 rounded-sm brne-flat py-[calc((var(--brne-option-height,calc(1lh+--spacing(3)))-1lh)/2)] brne-text-field brne-own-option outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-(--brne-fade,45%)"
          >
            <span className="min-w-0 truncate">{option.label}</span>
            <SelectItemIndicator className="brne-tick-mark absolute flex size-(--brne-icon-small,--spacing(3.5)) items-center justify-center">
              <CheckIcon className="size-(--brne-icon-small,--spacing(3.5))" aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}

export { Select };
