import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "@radix-ui/react-slot";
import * as React from "react";

import { clsx } from "clsx";

import { whileBusy } from "./press.ts";

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** It works on the last press. A turning mark takes the place of its content, it keeps its size and the focus, and a press does nothing. */
    busy?: boolean;
  };

/**
 * berberine `kit_components.press_type`: what a Button becomes inside a Toolbar. The Toolbar gives its item part here, so
 * this file loads no UI SDK, and a page with no Toolbar does not pay for it (`ui_sdk.lazy`).
 * @internal
 */
const ToolbarItemContext = React.createContext<React.ComponentType<{ disabled: boolean; render: React.ReactElement }> | null>(null);

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-md whitespace-nowrap transition-all focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-(--brne-fade,45%) data-disabled:pointer-events-none data-disabled:opacity-(--brne-fade,45%) [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "brne-raised brne-tone-accent",
        destructive: "brne-raised brne-tone-danger",
        outline: "brne-raised",
        secondary: "brne-raised brne-tone-quiet",
        ghost: "border border-transparent brne-flat",
        link: "brne-link underline-offset-4",
      },
      size: {
        default: "brne-text-control h-(--brne-button-md-height,--spacing(8)) px-(--brne-button-md-side,--spacing(3)) gap-(--brne-button-md-gap,--spacing(1.5)) py-0 has-[>svg]:px-[calc(var(--brne-button-md-side,--spacing(3))-var(--spacing)*0.5)] [&_svg:not([class*='size-'])]:size-(--brne-button-md-icon,--spacing(4))",
        xs: "brne-text-control-small h-(--brne-button-xs-height,max(24px,--spacing(6))) gap-(--brne-button-xs-gap,--spacing(1.5)) px-(--brne-button-xs-side,--spacing(2)) has-[>svg]:px-[calc(var(--brne-button-xs-side,--spacing(2))-var(--spacing)*0.5)] [&_svg:not([class*='size-'])]:size-(--brne-button-xs-icon,--spacing(4))",
        sm: "brne-text-control-small h-(--brne-button-sm-height,max(24px,--spacing(7))) gap-(--brne-button-sm-gap,--spacing(1.5)) px-(--brne-button-sm-side,--spacing(2.5)) has-[>svg]:px-[calc(var(--brne-button-sm-side,--spacing(2.5))-var(--spacing)*0.5)] [&_svg:not([class*='size-'])]:size-(--brne-button-sm-icon,--spacing(4))",
        lg: "brne-text-control h-(--brne-button-lg-height,--spacing(9)) px-(--brne-button-lg-side,--spacing(4)) gap-(--brne-button-lg-gap,--spacing(1.5)) has-[>svg]:px-[calc(var(--brne-button-lg-side,--spacing(4))-var(--spacing)*0.5)] [&_svg:not([class*='size-'])]:size-(--brne-button-lg-icon,--spacing(4))",
        icon: "brne-text-control gap-(--brne-button-md-gap,--spacing(1.5)) size-(--brne-button-md-height,--spacing(8)) [&_svg:not([class*='size-'])]:size-(--brne-button-md-icon,--spacing(4))",
        "icon-xs": "brne-text-control gap-(--brne-button-xs-gap,--spacing(1.5)) size-(--brne-button-xs-height,max(24px,--spacing(6))) [&_svg:not([class*='size-'])]:size-(--brne-button-xs-icon,--spacing(4))",
        "icon-sm": "brne-text-control gap-(--brne-button-sm-gap,--spacing(1.5)) size-(--brne-button-sm-height,max(24px,--spacing(7))) [&_svg:not([class*='size-'])]:size-(--brne-button-sm-icon,--spacing(4))",
        "icon-lg": "brne-text-control gap-(--brne-button-lg-gap,--spacing(1.5)) size-(--brne-button-lg-height,--spacing(9)) [&_svg:not([class*='size-'])]:size-(--brne-button-lg-icon,--spacing(4))",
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
  busy = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  const ToolbarItem = React.use(ToolbarItemContext);
  const button = {
    "data-slot": "button",
    "data-variant": variant,
    "data-size": size,
    className: clsx(buttonVariants({ variant, size, className }), busy && "brne-busy"),
    ...props,
    ...(busy ? whileBusy : {}),
  };

  if (ToolbarItem === null) return <Comp {...button} />;
  const { disabled, ...item } = button;
  return <ToolbarItem disabled={disabled === true} render={<Comp {...item} />} />;
}

export { Button, buttonVariants, ToolbarItemContext };
