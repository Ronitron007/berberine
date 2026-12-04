import { CheckIcon, ChevronDownIcon } from "lucide-react";
import {
  Combobox as ComboboxRoot,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox";

import { clsx } from "clsx";

// deepWidgets `ui_sdk.controls`: one closed Combobox on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). It is a Select
// with a text field: typed text filters the options by label. The props are ours, and no UI SDK part, prop, or change
// detail goes out (`ui_sdk.surface`). The classes use the token map of page.css (`ui_sdk.theme`). The keys and the
// focus are those of UI SDK. `autoHighlight` is an option of UI SDK: the first match is highlighted while a person
// types, so Enter chooses it.

/** One option of a Combobox. */
export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

export interface ComboboxProps {
  /** The visible label. It is also the accessible name of the text field. */
  label: string;
  options: readonly ComboboxOption[];
  /** The selected value. `null`, or a value with no option, shows an empty field with the placeholder. */
  value: string | null;
  /** Runs when a person chooses another option. It never gives `null`. */
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

function Combobox({ label, options, value, onValueChange, placeholder = "Search", disabled = false, className }: ComboboxProps) {
  const items = options.map((option) => ({ value: option.value, label: option.label, disabled: option.disabled === true }));
  return (
    <ComboboxRoot
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      autoHighlight
      disabled={disabled}
    >
      <div className={clsx("flex min-w-0 flex-col gap-1", className)} data-dw="combobox">
        <ComboboxLabel className="text-xs text-muted-foreground data-disabled:opacity-50">{label}</ComboboxLabel>
        <div className="relative flex min-w-0 items-center">
          <ComboboxInput
            placeholder={placeholder}
            className={clsx(
              "h-8 w-full min-w-0 rounded-md border border-input bg-transparent py-1 pr-8 pl-3 text-sm shadow-xs transition-[color,box-shadow] outline-none",
              "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
              "data-disabled:cursor-not-allowed data-disabled:opacity-50 dark:bg-input/30",
            )}
            data-dw="combobox-input"
          />
          <ComboboxTrigger
            aria-label={`Open ${label}`}
            className="absolute right-1 flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none data-disabled:opacity-50"
            data-dw="combobox-trigger"
          >
            <ChevronDownIcon className="size-4" aria-hidden="true" />
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent
        sideOffset={4}
        collisionPadding={8}
        className={clsx(
          "m-0 max-h-(--available-height) min-w-(--anchor-width) overflow-x-hidden overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-dw="combobox-content"
      >
        <ComboboxList>
          {(state) =>
            (state.items as readonly ComboboxOption[]).map((item) => (
              <ComboboxItem
                key={item.value}
                value={item.value}
                label={item.label}
                disabled={item.disabled === true}
                className="relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50"
              >
                <span className="min-w-0 truncate">{item.label}</span>
                <ComboboxItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center">
                  <CheckIcon className="size-3.5" aria-hidden="true" />
                </ComboboxItemIndicator>
              </ComboboxItem>
            ))
          }
        </ComboboxList>
        <ComboboxEmpty className="px-2 py-1.5 text-sm text-muted-foreground">No match</ComboboxEmpty>
      </ComboboxContent>
    </ComboboxRoot>
  );
}

export { Combobox };
