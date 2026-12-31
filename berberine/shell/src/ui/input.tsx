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
        "h-(--brne-field-height,--spacing(8)) w-full max-w-(--brne-field-most,none) min-w-0 rounded-md brne-well px-(--brne-field-side,--spacing(2.5)) py-0 brne-text-field transition-all selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-(--brne-fade,45%)",
        "focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
