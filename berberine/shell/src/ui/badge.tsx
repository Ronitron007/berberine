import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import * as React from "react";

import { clsx } from "clsx";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center-safe gap-1 h-5 overflow-hidden rounded-sm border px-2 py-0 text-[11px] font-semibold leading-4 whitespace-nowrap transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus aria-invalid:border-destructive-text [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "border-primary-border bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary: "border-input bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
        destructive:
          "border-destructive bg-destructive text-destructive-foreground [a&]:hover:bg-destructive/90",
        outline:
          "border-input text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        // The states, with the same tokens as the Alert (skins.tokens).
        success: "border-success-border bg-success-fill text-success",
        warning: "border-warning-border bg-warning-fill text-warning",
        info: "border-info-border bg-info-fill text-info",
        ghost: "border-transparent [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        link: "border-transparent text-foreground underline-offset-4 [a&]:hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * A small label with a tone, such as "Draft" or "Failed".
 * @match-words badge, label tag, status label, pill label
 * @match-none no tag, role, or type marks a small label; it is a plain styled span.
 * @program Badge
 */
function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={clsx(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
