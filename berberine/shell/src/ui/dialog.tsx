import type { ReactNode } from "react";
import { XIcon } from "lucide-react";
import { Dialog as DialogRoot, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";

import { clsx } from "clsx";

// berberine `ui_sdk.controls`: one closed Dialog on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). A button opens a
// modal box with a title and the children. The open state is in the part, so a host write does not open the box. The
// props are ours, and no UI SDK part or prop goes out (`ui_sdk.surface`). The classes use the token map of page.css
// (`ui_sdk.theme`). The keys and the focus are those of UI SDK: Escape, the close button, and a press on the backdrop
// close the box, and the focus goes back to the button.

export interface DialogProps {
  /** The text of the button that opens the box. */
  label: string;
  /** The title of the box. It is also the accessible name of the box. */
  title: string;
  children?: ReactNode;
  /** Layout classes of the outer element. */
  className?: string;
}

/**
 * A button that opens a box over the page, such as for details or help. The page can not close it: a person does, so show the result of a form in it.
 * @match-words dialog, modal, popup window, overlay box
 * @match-rule tag=dialog
 * @match-rule role=dialog
 * @program Dialog
 */
function Dialog({ label, title, children, className }: DialogProps) {
  return (
    <DialogRoot>
      <div className={clsx("flex min-w-0", className)} data-brne="dialog">
        <DialogTrigger
          className={clsx(
            "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input bg-card px-3 text-sm font-semibold whitespace-nowrap brne-raised transition-all outline-none",
            "hover:bg-accent hover:text-accent-foreground active:bg-well active:brne-pressed focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
          )}
          data-brne="dialog-trigger"
        >
          {label}
        </DialogTrigger>
      </div>
      <DialogBackdrop className="fixed inset-0 bg-backdrop transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none" />
      <DialogContent
        className={clsx(
          "fixed top-1/2 left-1/2 m-0 flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-lg border border-input bg-popover p-4 text-popover-foreground brne-raised outline-none",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-brne="dialog-content"
      >
        <div className="flex items-start justify-between gap-2">
          <DialogTitle className="m-0 font-brand text-sm font-semibold">{title}</DialogTitle>
          <DialogClose
            aria-label="Close"
            className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus"
            data-brne="dialog-close"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </DialogClose>
        </div>
        <div className="flex min-w-0 flex-col gap-3">{children}</div>
      </DialogContent>
    </DialogRoot>
  );
}

export { Dialog };
