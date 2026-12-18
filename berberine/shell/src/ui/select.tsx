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

// berberine `ui_sdk.select`: one closed Select on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). The props are ours,
// and no UI SDK part, prop, or change detail goes out, so a beta change stays in this file (`ui_sdk.surface`). The
// classes use the token map of page.css; the shell does not import @ui-sdk/core/web.css (`ui_sdk.theme`). The keys and
// the focus are those of UI SDK: this file does not change them.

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
      <div className={clsx("flex min-w-0 flex-col gap-1", className)} data-brne="select">
        <SelectLabel className="text-[11px] text-muted-foreground data-disabled:opacity-45">{label}</SelectLabel>
        <SelectTrigger
          className={clsx(
            "flex h-8 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input brne-well px-2.5 text-sm whitespace-nowrap transition-all outline-none",
            "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
            "data-placeholder:text-muted-foreground data-disabled:cursor-not-allowed data-disabled:opacity-45 aria-invalid:border-destructive-text",
          )}
          data-brne="select-trigger"
        >
          <SelectValue className="min-w-0 truncate text-start" data-brne="select-value" />
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </SelectTrigger>
      </div>
      <SelectContent
        sideOffset={4}
        collisionPadding={8}
        className={clsx(
          "m-0 max-h-(--available-height) min-w-(--anchor-width) overflow-x-hidden overflow-y-auto rounded-md border border-input bg-popover p-1 text-popover-foreground brne-raised",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-brne="select-content"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            label={option.label}
            disabled={option.disabled === true}
            className="relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-xs outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-45"
          >
            <span className="min-w-0 truncate">{option.label}</span>
            <SelectItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center">
              <CheckIcon className="size-3.5" aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  );
}

export { Select };
