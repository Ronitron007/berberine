"use client";

import * as ProgressPrimitive from "@radix-ui/react-progress";
import * as React from "react";

import { clsx } from "clsx";

function Progress({
  className,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={clsx("relative h-2 w-full overflow-hidden rounded-full bg-muted border border-input shadow-[inset_0_1px_2px_var(--bb-depth-shadow)]", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full w-full flex-1 bg-primary transition-all"
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
