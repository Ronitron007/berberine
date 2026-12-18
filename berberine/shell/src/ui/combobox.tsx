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

// berberine `ui_sdk.controls`: one closed Combobox on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). It is a Select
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

/**
 * A field that finds one option of a long list as a person types.
 * @match-words combobox, searchable select, autocomplete, type to find
 * @match-none a hand made combobox has no fixed tag, role, or type that the 6 conditions can find.
 * @program Combobox
 */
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
      <div className={clsx("flex min-w-0 flex-col gap-1", className)} data-brne="combobox">
        <ComboboxLabel className="text-[11px] text-muted-foreground data-disabled:opacity-45">{label}</ComboboxLabel>
        <div className="relative flex min-w-0 items-center">
          <ComboboxInput
            placeholder={placeholder}
            className={clsx(
              "h-8 w-full min-w-0 rounded-md border border-input brne-well py-0 pr-8 pl-2.5 text-sm transition-all outline-none",
              "placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
              "data-disabled:cursor-not-allowed data-disabled:opacity-45 aria-invalid:border-destructive-text",
            )}
            data-brne="combobox-input"
          />
          <ComboboxTrigger
            aria-label={`Open ${label}`}
            className="absolute right-1 flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus data-disabled:opacity-45"
            data-brne="combobox-trigger"
          >
            <ChevronDownIcon className="size-4" aria-hidden="true" />
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent
        sideOffset={4}
        collisionPadding={8}
        className={clsx(
          "m-0 max-h-(--available-height) min-w-(--anchor-width) overflow-x-hidden overflow-y-auto rounded-md border border-input bg-popover p-1 text-popover-foreground brne-raised",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-brne="combobox-content"
      >
        <ComboboxList>
          {(state) =>
            (state.items as readonly ComboboxOption[]).map((item) => (
              <ComboboxItem
                key={item.value}
                value={item.value}
                label={item.label}
                disabled={item.disabled === true}
                className="relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-xs outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-45"
              >
                <span className="min-w-0 truncate">{item.label}</span>
                <ComboboxItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center">
                  <CheckIcon className="size-3.5" aria-hidden="true" />
                </ComboboxItemIndicator>
              </ComboboxItem>
            ))
          }
        </ComboboxList>
        <ComboboxEmpty className="px-2 py-1.5 text-xs text-muted-foreground">No match</ComboboxEmpty>
      </ComboboxContent>
    </ComboboxRoot>
  );
}

export { Combobox };
