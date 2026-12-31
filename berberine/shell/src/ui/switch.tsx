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
        "peer brne-reach brne-track brne-check inline-flex h-(--brne-switch-height,--spacing(4.5)) w-(--brne-switch-width,--spacing(8)) shrink-0 items-center rounded-knob p-(--brne-switch-gap,1px) [--brne-knob-room:calc(var(--brne-switch-height,--spacing(4.5))-2*var(--brne-switch-gap,1px)-2*var(--brne-line,1px))] transition-all focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-(--brne-fade,45%)",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="brne-thumb brne-knob pointer-events-none block aspect-square h-[min(var(--brne-knob,var(--brne-knob-room)),var(--brne-knob-room))] mx-[max(0px,calc((var(--brne-knob-room)-var(--brne-knob,var(--brne-knob-room)))/2))] rounded-knob transition-[transform,height,margin] [--brne-knob:var(--brne-switch-knob-off)] data-[state=checked]:[--brne-knob:var(--brne-switch-knob-on)] [button:enabled:active>&]:[--brne-knob:var(--brne-switch-knob-pressed)] data-[state=checked]:translate-x-[calc(var(--brne-switch-width,--spacing(8))-var(--brne-switch-height,--spacing(4.5)))]"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
