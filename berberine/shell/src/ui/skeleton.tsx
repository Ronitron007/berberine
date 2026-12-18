import { announce } from "@ui-sdk/core";
import { type ReactNode, useEffect } from "react";

import { clsx } from "clsx";

// berberine `kit_components.frame`: the grey shapes of a layout that loads. It is plain markup: UI SDK has no control for it.

export interface SkeletonProps {
  /** What loads, such as "Loading the board". A screen reader hears it one time. It does not show. */
  label: string;
  /** SkeletonShapes, placed as the parts of the final layout. Plain elements can group them. The default is three lines of text. */
  children?: ReactNode;
  /** Layout classes of the group, such as `flex-row`. The shapes stand below each other with a small gap. */
  className?: string;
}

export interface SkeletonShapeProps {
  /** `line` is a line of text, `box` is a card or a picture, and `mark` is an icon or an Avatar. The default is `line`. */
  kind?: "line" | "box" | "mark";
  /** The size, such as `w-2/3`. With no size, a line and a box take the whole width, and a mark has 32 points. */
  className?: string;
}

/**
 * Shows the layout before its data is there. Take it away when the data comes. For an error or no data, use Alert or Empty.
 * @match-words skeleton, loading placeholder, shimmer, loading blocks
 * @match-none no tag, role, or type marks a loading placeholder; it is a styled div.
 * @program later: programs.facts
 */
function Skeleton({ label, children, className }: SkeletonProps) {
  // A region that comes into the page with its text is silent, so the region of UI SDK says it.
  useEffect(() => { announce(label); }, [label]);
  return (
    <div className="min-w-0" data-brne="skeleton">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={clsx("flex min-w-0 flex-col gap-2 animate-pulse motion-reduce:animate-none", className)}>
        {children ?? <><SkeletonShape /><SkeletonShape /><SkeletonShape className="w-2/3" /></>}
      </div>
    </div>
  );
}

/** One grey shape in a Skeleton. */
function SkeletonShape({ kind = "line", className }: SkeletonShapeProps) {
  return (
    <div
      className={clsx(
        "shrink-0 bg-foreground/12 forced-colors:border",
        kind === "line" && "h-3 rounded-sm",
        kind === "box" && "h-16 rounded-md",
        kind === "mark" && "size-8 rounded-sm",
        className,
      )}
      data-brne="skeleton-shape"
    />
  );
}

export { Skeleton, SkeletonShape };
