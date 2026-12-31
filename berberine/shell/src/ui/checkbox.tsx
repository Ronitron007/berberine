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
        "peer brne-reach brne-track brne-check size-(--brne-checkbox-size,--spacing(4)) shrink-0 rounded-xs transition-all focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-(--brne-fade,45%)",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid h-0 place-content-center text-current transition-none"
      >
        <CheckIcon className="size-[calc(var(--brne-checkbox-size,--spacing(4))-var(--brne-line,1px)*2)]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
