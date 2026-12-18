import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as React from "react";

import { clsx } from "clsx";

// The shadcn switch (new-york v4) on @radix-ui/react-switch. berberine: clsx in place of cn, as in the other pieces.

/**
 * A switch for a setting that acts at once. It has no label of its own: give it an `aria-label`, or a `<label>` with its `id`.
 * @match-words switch, on off switch, setting switch, toggle switch
 * @match-rule role=switch
 * @program later: programs.controls
 */
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={clsx(
        "peer data-[state=checked]:bg-primary data-[state=checked]:border-primary-border inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border border-input p-px brne-well transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="bg-foreground border border-thumb-border brne-raised data-[state=checked]:bg-primary-foreground data-[state=checked]:border-primary-border pointer-events-none block size-3.5 rounded-full transition-transform data-[state=checked]:translate-x-[14px] data-[state=unchecked]:translate-x-0"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
