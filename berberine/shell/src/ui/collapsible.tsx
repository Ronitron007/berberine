import { Collapsible as CollapsibleRoot, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { clsx } from "clsx";

// berberine `kit_components.base`: one closed Collapsible on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`), a heading
// that opens and closes one panel. The props are ours (`ui_sdk.surface`).

export interface CollapsibleProps {
  /** The heading. A press on it opens or closes the panel. */
  title: string;
  /** Short text at the end of the heading, such as a count. It shows also while the panel is closed. */
  note?: ReactNode;
  /** The panel. It stays mounted while it is closed, so a field in it keeps its text, and a timer in it runs on. */
  children?: ReactNode;
  /** With `open`, the page owns the state. Without it, the panel owns it and starts with `defaultOpen`. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/**
 * A heading that opens and closes one part of the page.
 * @match-words collapsible, accordion, expand collapse, details section
 * @match-rule tag=details + hasChild=summary
 * @program later: programs.frame
 */
function Collapsible({ title, note, children, open, defaultOpen = false, onOpenChange, disabled = false, className }: CollapsibleProps) {
  return (
    <CollapsibleRoot
      {...(open === undefined ? { defaultOpen } : { open })}
      onOpenChange={(next) => { onOpenChange?.(next); }}
      disabled={disabled}
      className={clsx("flex min-w-0 flex-col", className)}
      data-brne="collapsible"
    >
      <CollapsibleTrigger
        className={clsx(
          "group flex h-8 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-card px-2.5 text-sm font-semibold brne-raised transition-colors",
          "hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus data-disabled:pointer-events-none data-disabled:opacity-45",
        )}
        data-brne="collapsible-trigger"
      >
        <span className="min-w-0 flex-1 truncate text-start">{title}</span>
        {note === undefined ? null : <span className="shrink-0 text-[11px] font-normal text-muted-foreground">{note}</span>}
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-data-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsiblePanel
        keepMounted
        className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-150 data-starting-style:h-0 data-ending-style:h-0 motion-reduce:transition-none"
        data-brne="collapsible-panel"
      >
        <div className="px-2.5 pt-2 pb-1.5 text-sm">{children}</div>
      </CollapsiblePanel>
    </CollapsibleRoot>
  );
}

export { Collapsible };
