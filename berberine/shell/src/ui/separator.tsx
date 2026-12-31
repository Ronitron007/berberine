"use client";

import * as SeparatorPrimitive from "@radix-ui/react-separator";
import * as React from "react";

import { clsx } from "clsx";

/**
 * A thin line between two parts.
 * @match-words separator, divider, horizontal line, rule line
 * @match-rule tag=hr
 * @program Separator
 */
function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={clsx(
        "shrink-0 bg-border data-[orientation=horizontal]:h-(--brne-divider-thick,1px) data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-(--brne-divider-thick,1px)",
        className,
      )}
      {...props}
    />
  );
}

export { Separator };
