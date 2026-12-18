import { type ComponentProps, type ReactNode, useId } from "react";

import { clsx } from "clsx";

import { Badge } from "./badge.tsx";
import { nothing } from "./slot.ts";

// berberine `kit_components.status_card`: one item of a feed or a board, with its state as a word in a pill. It is plain
// markup around our Badge: UI SDK has no control for it.

export type StatusCardTone = "default" | "info" | "success" | "warning" | "destructive";

export interface StatusCardProps extends Omit<ComponentProps<"article">, "title"> {
  /**
   * The state of the item in a word or two, such as "Claimed". It shows first in the top row, as a pill in the colour of
   * `tone`, the tones of StatusDot. `default` is for a thing that waits or is off.
   */
  status?: { label: string; tone?: StatusCardTone } | undefined;
  /** The rest of the top row, such as a Badge of the kind and a TimeText. */
  top?: ReactNode;
  /** The title of the item. It is a heading, so a screen reader can go from card to card. It also names the card. */
  title?: ReactNode;
  /** The level of the heading of the title. Use 2 when the page has no heading above the cards. */
  level?: 2 | 3 | 4;
  /** The body, such as a ClampedText and the refs. */
  children?: ReactNode;
  /** The bottom row, such as small Buttons and a Select. */
  actions?: ReactNode;
  /** An archived item: its title and its body show in the quiet colour. */
  muted?: boolean;
}

const PILLS = {
  default: "outline",
  info: "info",
  success: "success",
  warning: "warning",
  destructive: "destructive",
} as const;

/**
 * One item of a feed or a board, such as a task, a post, or a ticket, with its state as a word in a coloured pill.
 * @match-words status card, post card, item card, task card, ticket card, handoff card, kanban card, feed item, card for each item, card for each post, container, enclosure
 * @match-rule tag=article
 * @program later: programs.frame
 */
function StatusCard({ status, top, title, level = 3, children, actions, muted = false, className, ...props }: StatusCardProps) {
  const name = useId();
  const state = useId();
  const named = !nothing(title);
  const quiet = muted ? "text-muted-foreground" : undefined;
  const Heading = `h${String(level)}` as "h2" | "h3" | "h4";
  const head = status !== undefined || !nothing(top);
  return (
    <article
      {...props}
      aria-labelledby={props["aria-labelledby"] ?? (named && props["aria-label"] === undefined ? name : undefined)}
      // The state pill stands before the heading, so a person who goes from heading to heading would miss it.
      aria-describedby={props["aria-describedby"] ?? (status === undefined ? undefined : state)}
      className={clsx(
        "flex min-w-0 flex-col gap-2 rounded-lg border border-input bg-card p-2.5 text-card-foreground brne-raised",
        className,
      )}
      data-brne="status-card"
      data-slot="status-card"
      data-tone={status?.tone ?? "default"}
    >
      {head || named ? (
        <div className="flex min-w-0 flex-col gap-1" data-brne="status-card-head">
          {head ? (
            <div className="flex min-h-5 min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground" data-brne="status-card-top">
              {status === undefined ? null : (
                <Badge
                  id={state}
                  variant={muted ? "outline" : PILLS[status.tone ?? "default"]}
                  className="max-w-full"
                  data-brne="status-card-status"
                  title={status.label}
                >
                  <span className="truncate">{status.label}</span>
                </Badge>
              )}
              {top}
            </div>
          ) : null}
          {named ? (
            <Heading id={name} className={clsx("m-0 text-sm leading-snug font-semibold wrap-anywhere", quiet)} data-brne="status-card-title">
              {title}
            </Heading>
          ) : null}
        </div>
      ) : null}
      {nothing(children) ? null : (
        <div className={clsx("flex min-w-0 flex-col gap-1.5 text-sm wrap-anywhere", quiet)} data-brne="status-card-body">
          {children}
        </div>
      )}
      {nothing(actions) ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" data-brne="status-card-actions">
          {actions}
        </div>
      )}
    </article>
  );
}

export { StatusCard };
