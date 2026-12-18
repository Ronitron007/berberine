import { clsx } from "clsx";

// berberine `kit_components.frame`: one quiet line that tells the state of the page. It is plain markup: UI SDK has no
// control for it.

export interface StatusLineProps {
  /**
   * A few words, such as "Saved". A screen reader hears each change. Give an empty text when there is nothing to tell, and
   * keep the StatusLine in the page: it keeps its height, and a new StatusLine is silent. Use an Alert for an error.
   */
  text: string;
  /** Layout classes, such as `ms-auto`. */
  className?: string;
}

/**
 * One quiet line that tells the state of the page, such as "Saved".
 * @match-words status line, status text, saved indicator, quiet status
 * @match-rule role=status
 * @program later: programs.facts
 */
function StatusLine({ text, className }: StatusLineProps) {
  return <p role="status" className={clsx("m-0 min-h-4 min-w-0 text-[11px] leading-4 wrap-anywhere text-muted-foreground", className)} data-brne="status-line">{text}</p>;
}

export { StatusLine };
