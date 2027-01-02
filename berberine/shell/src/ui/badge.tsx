import { cva, type VariantProps } from "class-variance-authority";
import { Slot, Slottable } from "@radix-ui/react-slot";
import * as React from "react";

import { clsx } from "clsx";
import { TriangleAlertIcon } from "lucide-react";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center-safe gap-(--brne-badge-gap,--spacing(1)) h-(--brne-badge-height,--spacing(5)) overflow-hidden rounded-sm px-(--brne-badge-side,--spacing(2)) py-0 brne-text-tag whitespace-nowrap transition-[color,background-color,border-color,box-shadow] focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus [&>svg]:pointer-events-none [&>svg]:size-(--brne-icon-tiny,--spacing(3))",
  {
    variants: {
      variant: {
        default: "brne-note brne-tone-accent",
        secondary: "brne-note brne-tone-quiet",
        destructive: "brne-note brne-tone-danger",
        outline: "brne-note brne-tone-clear",
        success: "brne-note brne-tone-success",
        warning: "brne-note brne-tone-warning",
        info: "brne-note brne-tone-info",
        ghost: "border border-transparent brne-flat",
        link: "border border-transparent text-foreground underline-offset-4 [a&]:hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * A small label with a tone, such as "Draft" or "Failed". `warning` shows its own icon, unless you give one.
 * @match-words badge, label tag, status label, pill label
 * @match-none no tag, role, or type marks a small label; it is a plain styled span.
 * @program Badge
 */
function Badge({
  className,
  variant = "default",
  asChild = false,
  children,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={clsx(badgeVariants({ variant }), className)}
      {...props}
    >
      {variant === "warning" ? <TriangleAlertIcon aria-hidden="true" className="shrink-0 [&:has(~svg)]:hidden" /> : null}
      <Slottable>{children}</Slottable>
    </Comp>
  );
}

export { Badge, badgeVariants };
