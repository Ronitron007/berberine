"use client";

import { CheckIcon } from "lucide-react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as React from "react";

import { clsx } from "clsx";

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={clsx(
        "peer size-4 shrink-0 rounded-[3px] border border-input transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-root dark:focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:border-root data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=unchecked]:shadow-[inset_0_1px_2px_var(--bb-depth-shadow)]",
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
