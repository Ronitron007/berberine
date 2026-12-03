import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as React from "react";

import { clsx } from "clsx";

// The shadcn switch (new-york v4) on @radix-ui/react-switch. deepWidgets: clsx in place of cn, as in the other pieces.

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={clsx(
        "peer data-[state=checked]:bg-primary data-[state=checked]:border-bark data-[state=unchecked]:bg-input inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border border-input p-px shadow-[inset_0_1px_2px_var(--bb-depth-shadow)] transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-bark dark:focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="bg-foreground border border-ink shadow-[0_1px_2px_var(--bb-depth-shadow)] data-[state=checked]:bg-primary-foreground data-[state=checked]:border-bark pointer-events-none block size-3.5 rounded-full transition-transform data-[state=checked]:translate-x-[14px] data-[state=unchecked]:translate-x-0"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
