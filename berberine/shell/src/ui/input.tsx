import * as React from "react";

import { clsx } from "clsx";

/**
 * A text field of one line. It has no label of its own: give it an `aria-label`, or a `<label>` with its `id`.
 * @match-words text input, text field, single-line input, form field
 * @match-rule tag=input + type=!hidden,checkbox,radio,range,number,date,file + attr=!role
 * @program Input
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={clsx(
        "h-8 w-full min-w-0 rounded-md border border-input brne-well px-2.5 py-0 text-sm transition-all outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
        "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
        "aria-invalid:border-destructive-text",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
