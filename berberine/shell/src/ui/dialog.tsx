import type { ReactNode } from "react";
import { XIcon } from "lucide-react";
import { Dialog as DialogRoot, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog";

import { clsx } from "clsx";

import { Opening } from "./arrival.ts";
import { buttonVariants } from "./button.tsx";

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
          className={buttonVariants({ variant: "outline" })}
          data-brne="dialog-trigger"
        >
          {label}
        </DialogTrigger>
      </div>
      <DialogBackdrop className="fixed inset-0 bg-backdrop brne-enter" />
      <DialogContent
        className="fixed top-1/2 left-1/2 m-0 flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-(--brne-dialog-width,var(--container-sm)) -translate-x-1/2 -translate-y-1/2 flex-col gap-(--brne-dialog-gap,--spacing(3)) overflow-y-auto rounded-(--brne-dialog-corner,var(--dsw-radius-lg)) p-(--brne-dialog-side,--spacing(4)) brne-overlay brne-dialog brne-enter outline-none"
        data-brne="dialog-content"
      >
        <div className="brne-titles flex items-start justify-between gap-2">
          <DialogTitle className="m-0 brne-text-title brne-own-dialog">{title}</DialogTitle>
          <DialogClose
            aria-label="Close"
            className="group flex size-[max(24px,--spacing(6))] shrink-0 items-center justify-center rounded-sm brne-flat focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus"
            data-brne="dialog-close"
          >
            <XIcon className="size-(--brne-icon-normal,--spacing(4)) text-muted-foreground group-hover:text-inherit" aria-hidden="true" />
          </DialogClose>
        </div>
        <div className="flex min-w-0 flex-col gap-(--brne-dialog-gap,--spacing(3))"><Opening>{children}</Opening></div>
      </DialogContent>
    </DialogRoot>
  );
}

export interface DialogActionsProps {
  /** Buttons, in the order in which a person meets them. The skin says if they stand at the start, at the end, or share the width. */
  children?: ReactNode;
  /** Layout classes. */
  className?: string;
}

/** The Buttons at the end of a Dialog. */
function DialogActions({ children, className }: DialogActionsProps) {
  return <div className={clsx("brne-actions flex min-w-0 flex-wrap items-center gap-(--brne-dialog-actions,--spacing(2))", className)} data-brne="dialog-actions">{children}</div>;
}

export { Dialog, DialogActions };
