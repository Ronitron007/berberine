import { type ComponentProps, type ReactNode, useId } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

// berberine `kit_components.status_card`: one item of a feed or a board, with an edge in the colour of its state. It is
// plain markup: UI SDK has no control for it.

export interface StatusCardProps extends Omit<ComponentProps<"article">, "title"> {
  /**
   * The colour of the edge, with the tones of StatusDot. `default` is a quiet line, for a thing that waits or is off. The
   * colour alone does not tell the state: put a StatusDot with its word, or a Badge, in `top`.
   */
  tone?: "default" | "info" | "success" | "warning" | "destructive";
  /** The top row, such as a Badge, a StatusDot, and a TimeText. */
  top?: ReactNode;
  /** The title of the item. It also names the card for a screen reader. */
  title?: ReactNode;
  /** The body, such as a ClampedText and the refs. */
  children?: ReactNode;
  /** The bottom row, such as small Buttons and a Select. */
  actions?: ReactNode;
  /** An archived item: its title and its body show in the quiet colour. */
  muted?: boolean;
}

const EDGES = {
  default: "bg-input",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-primary",
  destructive: "bg-destructive-text",
};

/**
 * One item of a feed or a board, such as a task, a post, or a ticket, with an edge in the colour of its state.
 * @match-words status card, post card, item card, task card, ticket card, handoff card, kanban card, feed item, card for each item, card for each post, container, enclosure
 * @match-rule tag=article
 * @program later: programs.frame
 */
function StatusCard({ tone = "default", top, title, children, actions, muted = false, className, ...props }: StatusCardProps) {
  const name = useId();
  const named = !nothing(title);
  const quiet = muted ? "text-muted-foreground" : undefined;
  return (
    <article
      {...props}
      aria-labelledby={props["aria-labelledby"] ?? (named && props["aria-label"] === undefined ? name : undefined)}
      className={clsx(
        "relative flex min-w-0 flex-col gap-1.5 rounded-lg border border-input bg-card py-2.5 ps-3.5 pe-2.5 text-card-foreground brne-raised",
        className,
      )}
      data-brne="status-card"
      data-slot="status-card"
      data-tone={tone}
    >
      {/* An inner bar, not a left border: a frame with the round corners clips it, so its ends stay straight. Only the
          frame clips, so the focus marks of the buttons at the side of the card stay whole. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]" data-brne="status-card-frame">
        <span className={clsx("absolute inset-y-0 start-0 w-[3px]", EDGES[tone])} data-brne="status-card-edge" />
      </span>
      {nothing(top) ? null : (
        <div className="flex min-h-5 min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground" data-brne="status-card-top">
          {top}
        </div>
      )}
      {named ? (
        <div id={name} className={clsx("text-sm leading-snug font-semibold wrap-anywhere", quiet)} data-brne="status-card-title">
          {title}
        </div>
      ) : null}
      {nothing(children) ? null : (
        <div className={clsx("flex min-w-0 flex-col gap-1.5 text-sm wrap-anywhere", quiet)} data-brne="status-card-body">
          {children}
        </div>
      )}
      {nothing(actions) ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 pt-0.5" data-brne="status-card-actions">
          {actions}
        </div>
      )}
    </article>
  );
}

export { StatusCard };
