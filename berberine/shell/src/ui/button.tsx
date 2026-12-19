import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import * as React from "react";

import { clsx } from "clsx";

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

/**
 * berberine `kit_components.press_type`: what a Button becomes inside a Toolbar. The Toolbar gives its item part here, so
 * this file loads no UI SDK, and a page with no Toolbar does not pay for it (`ui_sdk.lazy`).
 * @internal
 */
const ToolbarItemContext = React.createContext<React.ComponentType<{ disabled: boolean; render: React.ReactElement }> | null>(null);

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md text-sm font-semibold whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-45 data-disabled:pointer-events-none data-disabled:opacity-45 aria-invalid:border-destructive-text [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "border brne-accent",
        destructive:
          "border border-destructive bg-destructive text-destructive-foreground brne-raised active:brne-pressed",
        outline:
          "border border-input bg-card brne-raised hover:bg-accent active:bg-well active:brne-pressed",
        secondary: "border border-input bg-secondary text-secondary-foreground brne-raised hover:bg-secondary/80 active:brne-pressed",
        ghost: "border border-transparent bg-transparent hover:bg-accent",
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

/**
 * A button for one action. Its variants are default, outline, secondary, ghost, link, and destructive.
 * @match-words action button, click button, submit button, primary action
 * @match-rule tag=button + attr=!aria-pressed + attr=!data-active + attr=!role + notInside=role:tablist,role:group
 * @program Button
 */
function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  const ToolbarItem = React.use(ToolbarItemContext);
  const button = {
    "data-slot": "button",
    "data-variant": variant,
    "data-size": size,
    className: clsx(buttonVariants({ variant, size, className })),
    ...props,
  };

  if (ToolbarItem === null) return <Comp {...button} />;
  // A Button that is off keeps its place for the arrow keys: the Toolbar sets `aria-disabled` and ignores the press.
  const { disabled, ...item } = button;
  return <ToolbarItem disabled={disabled === true} render={<Comp {...item} />} />;
}

export { Button, buttonVariants, ToolbarItemContext };
