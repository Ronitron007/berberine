import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import * as React from "react";

import { clsx } from "clsx";

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-semibold whitespace-nowrap transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-bark dark:focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "border border-bark bg-primary text-primary-foreground shadow-[1px_1px_3px_var(--bb-depth-shadow),-1px_-1px_0_rgba(255,255,255,0.18)] active:shadow-[inset_1px_1px_2px_rgba(0,0,0,0.35)] active:translate-y-px dark:shadow-[1px_1px_3px_var(--bb-depth-shadow),-1px_-1px_0_var(--bb-depth-hilite)]",
        destructive:
          "border border-berry bg-destructive text-flashbang shadow-[1px_1px_3px_var(--bb-depth-shadow)] active:shadow-[inset_1px_1px_2px_var(--bb-depth-shadow)] active:translate-y-px dark:bg-berry-fill",
        outline:
          "border border-input bg-card shadow-[1px_1px_3px_var(--bb-depth-shadow),-1px_-1px_0_var(--bb-depth-hilite)] hover:bg-accent active:bg-input active:shadow-[inset_1px_1px_2px_var(--bb-depth-shadow)] active:translate-y-px",
        secondary: "border border-input bg-secondary text-secondary-foreground shadow-[1px_1px_3px_var(--bb-depth-shadow),-1px_-1px_0_var(--bb-depth-hilite)] hover:bg-secondary/80 active:translate-y-px",
        ghost: "border border-transparent bg-transparent hover:bg-accent dark:hover:bg-accent/50",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default: "h-8 px-3 py-0 has-[>svg]:px-2.5",
        xs: "h-6 gap-1 rounded px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded px-2.5 text-xs has-[>svg]:px-2",
        lg: "h-9 px-4 has-[>svg]:px-3.5",
        icon: "size-8",
        "icon-xs": "size-6 rounded [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 rounded",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={clsx(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
