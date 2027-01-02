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
import { useSkinSize } from "./skin-size.ts";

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
  const gap = useSkinSize("--brne-popup-gap", 4);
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
      <div className={clsx("brne-labels max-w-(--brne-field-most,none) min-w-0 gap-(--brne-field-gap,--spacing(1))", className)} data-brne="combobox">
        <ComboboxLabel className="brne-text-label text-muted-foreground data-disabled:opacity-(--brne-fade,45%)">{label}</ComboboxLabel>
        <div className="relative flex min-w-0 items-center text-muted-foreground">
          <ComboboxInput
            placeholder={placeholder}
            className={clsx(
              "h-(--brne-field-height,--spacing(8)) w-full min-w-0 rounded-md brne-well py-0 pr-8 pl-(--brne-field-side,--spacing(2.5)) brne-text-field transition-all",
              "placeholder:text-muted-foreground focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus",
              "data-disabled:cursor-not-allowed data-disabled:opacity-(--brne-fade,45%)",
            )}
            data-brne="combobox-input"
          />
          <ComboboxTrigger
            aria-label={`Open ${label}`}
            className="absolute right-1 flex size-[max(24px,--spacing(6))] items-center justify-center rounded-sm brne-flat focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus data-disabled:opacity-(--brne-fade,45%)"
            data-brne="combobox-trigger"
          >
            <ChevronDownIcon className="size-(--brne-icon-normal,--spacing(4))" aria-hidden="true" />
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent
        sideOffset={gap}
        collisionPadding={8}
        className="m-0 max-h-(--available-height) max-w-(--brne-menu-most,none) min-w-[max(var(--anchor-width),min(var(--brne-menu-least,0px),100vw-1rem))] overflow-x-hidden overflow-y-auto rounded-md brne-overlay brne-enter p-(--brne-menu-side,--spacing(1))"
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
                className="brne-tick relative flex w-full cursor-default items-center gap-2 rounded-sm brne-flat py-[calc((var(--brne-option-height,calc(1lh+--spacing(3)))-1lh)/2)] brne-text-field brne-own-option outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-(--brne-fade,45%)"
              >
                <span className="min-w-0 truncate">{item.label}</span>
                <ComboboxItemIndicator className="brne-tick-mark absolute flex size-(--brne-icon-small,--spacing(3.5)) items-center justify-center">
                  <CheckIcon className="size-(--brne-icon-small,--spacing(3.5))" aria-hidden="true" />
                </ComboboxItemIndicator>
              </ComboboxItem>
            ))
          }
        </ComboboxList>
        <ComboboxEmpty className="px-2 py-1.5 brne-text-field brne-own-option text-muted-foreground">No match</ComboboxEmpty>
      </ComboboxContent>
    </ComboboxRoot>
  );
}

export { Combobox };
