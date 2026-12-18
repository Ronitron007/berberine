import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { clsx } from "clsx";

const alertVariants = cva(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-md border px-3 py-2 text-xs has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-2.5 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card border-input text-card-foreground",
        destructive:
          "bg-card border-destructive-text text-destructive-text *:data-[slot=alert-description]:text-destructive-text/90 [&>svg]:text-current",
        // The states info, success, and warning (skins.tokens): the text, the fill, and the border of each state. The text
        // colour and the fill mark the state, so the border is not the only mark and need not pass 3:1.
        info: "bg-info-fill border-info-border text-info [&>svg]:text-current",
        success: "bg-success-fill border-success-border text-success [&>svg]:text-current",
        warning: "bg-warning-fill border-warning-border text-warning [&>svg]:text-current",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * A short message in a box, such as an error with its reason.
 * @match-words alert, error box, warning box, error message
 * @match-rule role=alert
 * @program Alert
 */
function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={clsx(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={clsx("col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight", className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={clsx(
        "col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle };
