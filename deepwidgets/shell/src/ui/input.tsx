import * as React from "react";

import { clsx } from "clsx";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={clsx(
        "h-8 w-full min-w-0 rounded-md border border-input bg-input px-2.5 py-0 text-sm shadow-[inset_0_1px_2px_var(--bb-depth-shadow)] transition-all outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45",
        "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-bark dark:focus-visible:outline-primary",
        "aria-invalid:outline-destructive aria-invalid:outline-destructive/20",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
