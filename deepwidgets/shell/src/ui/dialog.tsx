import type { ReactNode } from "react";
import { XIcon } from "lucide-react";
import { Dialog as DialogRoot, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";

import { clsx } from "clsx";

// deepWidgets `ui_sdk.controls`: one closed Dialog on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). A button opens a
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

function Dialog({ label, title, children, className }: DialogProps) {
  return (
    <DialogRoot>
      <div className={clsx("flex min-w-0", className)} data-dw="dialog">
        <DialogTrigger
          className={clsx(
            "inline-flex h-8 items-center justify-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium whitespace-nowrap shadow-xs outline-none",
            "hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          )}
          data-dw="dialog-trigger"
        >
          {label}
        </DialogTrigger>
      </div>
      <DialogBackdrop className="fixed inset-0 bg-black/40 transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none" />
      <DialogContent
        className={clsx(
          "fixed top-1/2 left-1/2 m-0 flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-lg outline-none",
          "transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
        data-dw="dialog-content"
      >
        <div className="flex items-start justify-between gap-2">
          <DialogTitle className="m-0 text-sm font-semibold">{title}</DialogTitle>
          <DialogClose
            aria-label="Close"
            className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            data-dw="dialog-close"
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
