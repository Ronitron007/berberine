"use client";

import { CheckIcon } from "lucide-react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as React from "react";

import { clsx } from "clsx";

/**
 * A box to tick, such as for one item of a list. It has no label of its own: give it an `aria-label`, or a `<label>` with its `id`.
 * @match-words checkbox, tick box, check option, agree box
 * @match-rule tag=input + type=checkbox
 * @program Checkbox
 */
function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={clsx(
        "peer size-4 shrink-0 rounded-[3px] border border-input transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-destructive-text data-[state=checked]:border-primary-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=unchecked]:brne-well",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current transition-none"
      >
        <CheckIcon className="size-3.5" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
