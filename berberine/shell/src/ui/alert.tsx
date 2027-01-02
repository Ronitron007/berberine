import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { clsx } from "clsx";
import { TriangleAlertIcon } from "lucide-react";
import { useArrival } from "./arrival.ts";

const alertVariants = cva(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-md px-(--brne-notice-side,--spacing(3)) py-(--brne-notice-ends,--spacing(2)) brne-text-caption has-[>svg]:grid-cols-[var(--brne-icon-normal,calc(var(--spacing)*4))_1fr] has-[>svg]:gap-x-(--brne-notice-gap,--spacing(2.5)) [&>svg]:size-(--brne-icon-normal,--spacing(4)) [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "brne-note",
        destructive:
          "brne-note brne-tone-error *:data-[slot=alert-description]:text-destructive-text/90",
        info: "brne-note brne-tone-info",
        success: "brne-note brne-tone-success",
        warning: "brne-note brne-tone-warning",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * A short message in a box, such as an error with its reason. `warning` shows its own icon, unless you give one.
 * @match-words alert, error box, warning box, error message
 * @match-rule role=alert
 * @program Alert
 */
function Alert({
  className,
  variant,
  children,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  const arrival = useArrival();
  return (
    <div
      data-slot="alert"
      role="alert"
      className={clsx(arrival, alertVariants({ variant }), className)}
      {...props}
    >
      {variant === "warning" ? <TriangleAlertIcon aria-hidden="true" className="shrink-0 [&:has(~svg)]:hidden" /> : null}
      {children}
    </div>
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={clsx("col-start-2 line-clamp-1 min-h-4 brne-text-heading brne-own-alert", className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={clsx(
        "col-start-2 grid justify-items-start gap-1 brne-text-body text-muted-foreground [&_p]:leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle };
