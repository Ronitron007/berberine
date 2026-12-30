import type { ReactNode } from "react";
import { Popover as PopoverRoot, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";

import { clsx } from "clsx";

import { buttonVariants } from "./button.tsx";

export interface PopoverProps {
  /** The text of the button that opens the box. It is also the accessible name of the box. */
  label: string;
  children?: ReactNode;
  /** Layout classes of the outer element. */
  className?: string;
  /**
   * The content of the button in place of the label text, such as an icon. The label stays the accessible name of the
   * button. With it, the button has no look of its own: `triggerClassName` gives it.
   */
  trigger?: ReactNode;
  /** The classes of the button when `trigger` is set. */
  triggerClassName?: string;
  /** The box is open when the part mounts. */
  defaultOpen?: boolean;
  /** The width class of the box. The default is `w-64`. */
  width?: string;
}

/**
 * A button that opens a small box beside it, such as for options or help.
 * @match-words popover, popup box, options popup, help popup
 * @match-none no tag, role, or type marks a popover; it is a button plus a positioned div.
 * @program Popover
 */
function Popover({ label, children, className, trigger, triggerClassName, defaultOpen, width }: PopoverProps) {
  return (
    <PopoverRoot defaultOpen={defaultOpen ?? false}>
      <div className={clsx("flex min-w-0", className)} data-brne="popover">
        <PopoverTrigger
          className={trigger === undefined ? buttonVariants({ variant: "outline" }) : triggerClassName ?? ""}
          {...(trigger === undefined ? {} : { "aria-label": label, title: label })}
          data-brne="popover-trigger"
        >
          {trigger ?? label}
        </PopoverTrigger>
      </div>
      <PopoverContent
        sideOffset={4}
        collisionPadding={8}
        aria-label={label}
        className={clsx(
          "m-0 flex max-h-(--available-height) max-w-[calc(100vw-1rem)] flex-col gap-2 overflow-y-auto rounded-md p-3 text-sm brne-overlay outline-none",
          width ?? "w-64",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-brne="popover-content"
      >
        {children}
      </PopoverContent>
    </PopoverRoot>
  );
}

export { Popover };
