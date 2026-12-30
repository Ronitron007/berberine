"use client";

import * as ProgressPrimitive from "@radix-ui/react-progress";
import * as React from "react";

import { clsx } from "clsx";

/**
 * A bar that shows how much is done.
 * @match-words progress bar, loading bar, percent done, completion bar
 * @match-rule tag=progress
 * @match-rule role=progressbar
 * @program Progress
 */
function Progress({
  className,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={clsx("relative h-(--brne-progress-height,--spacing(2)) min-h-[calc(var(--brne-line,0px)*2+2px)] w-full overflow-hidden rounded-sm brne-track", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full w-full flex-1 brne-meter transition-all"
        style={{ transform: `translateX(-${100 - (value || 0)}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
