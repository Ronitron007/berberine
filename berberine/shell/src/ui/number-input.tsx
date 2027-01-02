import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { NumberInput as NumberInputRoot, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from "@ui-sdk/react/number-input";
import { MinusIcon, PlusIcon } from "lucide-react";

import { clsx } from "clsx";

export interface NumberInputProps {
  /** The label. It is also the accessible name. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /**
   * The number. `null` is an empty field. Keep it in page state and set it at once, and save it in `onValueCommit`: a
   * later answer of the host loses digits.
   */
  value: number | null;
  /** Runs at each change: each number inside the limits while a person types, and each step. An empty field gives `null`. */
  onValueChange: (value: number | null) => void;
  /** Runs one time at the end of a change: on Enter, when the focus leaves, or at the release of a button or a key. */
  onValueCommit?: (value: number | null) => void;
  /** The lowest number. A lower typed number becomes `min` at the end of the typing. From 0 up, the field takes no minus sign. */
  min?: number;
  /** The highest number. A higher typed number becomes `max` at the end of the typing. */
  max?: number;
  /**
   * How far a button or an arrow key moves the number. The default is 1. A typed number goes to the nearest step, so a
   * field for decimals needs a step such as 0.1.
   */
  step?: number;
  /** A short text after the field, such as "kg". It is not part of the value. */
  unit?: string;
  placeholder?: string;
  help?: string;
  /** What is wrong with the number. The field then shows as invalid. */
  error?: string | undefined;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

const STEP = "inline-flex h-(--brne-field-height,--spacing(8)) w-7 shrink-0 items-center justify-center rounded-md brne-raised transition-all data-disabled:pointer-events-none data-disabled:opacity-(--brne-fade,45%) [&_svg]:size-(--brne-icon-small,--spacing(3.5))";

/**
 * A field for one exact number, with buttons that go one step up and down. It has no format for money or percent: put the sign in `unit`.
 * @match-words number input, numeric field, quantity field, stepper
 * @match-rule tag=input + type=number
 * @program later: programs.controls
 */
function NumberInput({ label, hideLabel = false, value, onValueChange, onValueCommit, min, max, step = 1, unit, placeholder, help, error, disabled = false, className }: NumberInputProps) {
  const invalid = error !== undefined && error !== "";
  return (
    <Field invalid={invalid} disabled={disabled} className={clsx("brne-labels max-w-(--brne-field-most,none) min-w-0 gap-(--brne-field-gap,--spacing(1))", className)} data-brne="number-input">
      <FieldLabel className={hideLabel ? "sr-only" : "brne-text-label text-muted-foreground data-disabled:opacity-(--brne-fade,45%)"}>{label}</FieldLabel>
      <NumberInputRoot
        value={value}
        onValueChange={(next) => { onValueChange(next); }}
        onValueCommit={(next) => { onValueCommit?.(next); }}
        {...(min === undefined ? {} : { min })}
        {...(max === undefined ? {} : { max })}
        step={step}
        disabled={disabled}
      >
        <NumberInputGroup className="flex min-w-0 flex-wrap items-center brne-group gap-(--brne-group-gap,--spacing(1.5))">
          <NumberInputControl
            {...(placeholder === undefined ? {} : { placeholder })}
            className={clsx(
              "h-(--brne-field-height,--spacing(8)) w-20 min-w-0 grow rounded-md brne-well px-(--brne-field-side,--spacing(2.5)) brne-text-field tabular-nums transition-[border-color,opacity] placeholder:text-muted-foreground",
              "focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus",
              "disabled:cursor-not-allowed disabled:opacity-(--brne-fade,45%)",
            )}
            data-brne="number-input-control"
          />
          {unit === undefined ? null : <FieldDescription className="m-0 min-w-0 brne-text-caption wrap-anywhere text-muted-foreground data-disabled:opacity-(--brne-fade,45%)">{unit}</FieldDescription>}
          <div className="flex brne-group gap-(--brne-group-gap,--spacing(1.5))">
            <NumberInputDecrement aria-label={`Decrease ${label}`} className={STEP}><MinusIcon aria-hidden="true" /></NumberInputDecrement>
            <NumberInputIncrement aria-label={`Increase ${label}`} className={STEP}><PlusIcon aria-hidden="true" /></NumberInputIncrement>
          </div>
        </NumberInputGroup>
      </NumberInputRoot>
      {help === undefined ? null : <FieldDescription className="m-0 brne-text-label text-muted-foreground">{help}</FieldDescription>}
      {invalid ? <FieldError className="brne-text-label text-destructive-text">{error}</FieldError> : null}
    </Field>
  );
}

export { NumberInput };
