import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Textarea as TextareaControl } from "@ui-sdk/react/textarea";

import { clsx } from "clsx";

// berberine `kit_components.base`: one closed Textarea on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`), with its label,
// its help text, and its error. The props are ours (`ui_sdk.surface`).

export interface TextareaProps {
  /** The label. It is also the accessible name. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /** The text. Keep it in page state and set it at once: a later answer of the host loses letters. */
  value: string;
  onValueChange: (value: string) => void;
  /** Runs on Command+Enter on a Mac, and on Ctrl+Enter on other systems. Enter alone starts a new line. */
  onSubmit?: (value: string) => void;
  placeholder?: string;
  /** The lines that show when the text is short. The box grows with the text up to 12 lines, and then it scrolls. */
  rows?: number;
  help?: string;
  /** What is wrong with the text. The box then shows as invalid. */
  error?: string | undefined;
  /** Keeps the text as it is. A person can still select and copy it. */
  readOnly?: boolean;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/**
 * A text field of more lines, with its label, a help text, and an error. For a chat, use composer.
 * @match-words multi-line text, text area, notes field, long text input
 * @match-rule tag=textarea
 * @program later: programs.controls
 */
function Textarea({ label, hideLabel = false, value, onValueChange, onSubmit, placeholder, rows = 2, help, error, readOnly = false, disabled = false, className }: TextareaProps) {
  const invalid = error !== undefined && error !== "";
  return (
    <Field invalid={invalid} disabled={disabled} className={clsx("flex min-w-0 flex-col gap-1", className)} data-brne="textarea">
      <FieldLabel className={hideLabel ? "sr-only" : "text-[11px] text-muted-foreground data-disabled:opacity-45"}>{label}</FieldLabel>
      <TextareaControl
        value={value}
        onValueChange={(next) => { onValueChange(next); }}
        {...(onSubmit === undefined ? {} : { submitShortcut: "mod+enter" as const, onSubmit: (text: string) => { onSubmit(text); } })}
        {...(placeholder === undefined ? {} : { placeholder })}
        readOnly={readOnly}
        rows={rows}
        autoResize
        // `autoResize` sizes the box by its text and ignores `rows`, so the first height is a minimum height.
        style={{ minHeight: `calc(${String(rows)}lh + 0.875rem)` }}
        className={clsx(
          "max-h-[calc(12lh+0.875rem)] w-full min-w-0 resize-none rounded-md border border-input brne-well px-2.5 py-1.5 text-sm transition-[border-color,opacity] placeholder:text-muted-foreground",
          "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
          "aria-invalid:border-destructive-text disabled:cursor-not-allowed disabled:opacity-45",
        )}
        data-brne="textarea-control"
      />
      {help === undefined ? null : <FieldDescription className="m-0 text-[11px] text-muted-foreground">{help}</FieldDescription>}
      {invalid ? <FieldError className="text-[11px] text-destructive-text">{error}</FieldError> : null}
    </Field>
  );
}

export { Textarea };
