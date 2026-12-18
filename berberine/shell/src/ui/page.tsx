import type { ReactNode } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

// berberine `kit_components.frame`: the frame of a whole page. It is plain markup: UI SDK has no control for it.

export interface PageProps {
  /** What stays at the top, such as ClosableTabs, a Toolbar, or a title. The header of the window shows the name of the widget, so do not repeat it. */
  top?: ReactNode;
  /** The middle. Only this part scrolls. A child with the class `h-full` fills it. */
  children?: ReactNode;
  /** What stays at the bottom, such as a Composer or a StatusLine. */
  bottom?: ReactNode;
  /**
   * Takes away the space around the middle, for an editor, a canvas, or a SplitView that fills it. A control needs 5 points
   * to the edge for its focus mark, so give it a margin then.
   */
  flush?: boolean;
  /** Classes of the outer element, such as a background. The Page always fills the window, so use one Page, and put it in no Card. */
  className?: string;
}

const EDGE = "flex min-h-0 min-w-0 flex-col gap-2 overflow-auto px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

/**
 * Fills the window: a top and a bottom that stay, and a middle that scrolls.
 * @match-words page frame, app layout, header and footer, scroll area
 * @match-none no tag, role, or type marks a page frame; it is a styled div layout.
 * @program later: programs.frame
 */
function Page({ top, children, bottom, flush = false, className }: PageProps) {
  return (
    <div className={clsx("fixed inset-0 flex min-w-0 flex-col bg-card text-foreground", className)} data-brne="page">
      {/* In a window with too little room, the top and the bottom scroll too, and the middle keeps a few lines. */}
      {nothing(top) ? null : <header className={clsx(EDGE, "border-b border-input")} data-brne="page-top">{top}</header>}
      <main
        className={clsx("min-h-16 min-w-0 flex-1 basis-0 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus", !flush && "p-3")}
        data-brne="page-middle"
      >
        {children}
      </main>
      {nothing(bottom) ? null : <footer className={clsx(EDGE, "border-t border-input")} data-brne="page-bottom">{bottom}</footer>}
    </div>
  );
}

export { Page };
