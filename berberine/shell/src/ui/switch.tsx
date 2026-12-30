import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as React from "react";

import { clsx } from "clsx";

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
        "peer brne-track inline-flex h-4.5 w-8 shrink-0 items-center rounded-knob p-px transition-all focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="brne-thumb pointer-events-none block aspect-square h-full rounded-knob transition-transform data-[state=checked]:translate-x-3.5"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
