import { clsx } from "clsx";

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
 * @program StatusLine
 */
function StatusLine({ text, className }: StatusLineProps) {
  return <p role="status" className={clsx("m-0 min-h-[1lh] min-w-0 brne-text-label brne-own-hint wrap-anywhere text-muted-foreground", className)} data-brne="status-line">{text}</p>;
}

export { StatusLine };
