import * as React from "react";

import { clsx } from "clsx";

/**
 * A box with a title, a body, and a bottom, that groups parts which belong together.
 * @match-words card, panel box, grouped box, titled box
 * @match-none no tag, role, or type marks a box that groups parts; it is a styled div.
 * @program later: programs.frame
 */
function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={clsx(
        "flex flex-col gap-(--brne-card-gap,--spacing(5)) rounded-lg py-(--brne-card-ends,--spacing(5)) brne-plate",
        className,
      )}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={clsx(
        "brne-titles @container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-(--brne-card-side,--spacing(6)) has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-(--brne-card-ends,--spacing(6))",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={clsx("brne-text-title brne-own-card", className)}
      {...props}
    />
  );
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={clsx("brne-text-body text-muted-foreground", className)}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={clsx("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={clsx("px-(--brne-card-side,--spacing(6))", className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={clsx("brne-actions flex items-center px-(--brne-card-side,--spacing(6)) [.border-t]:pt-(--brne-card-ends,--spacing(6))", className)}
      {...props}
    />
  );
}

export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle };
