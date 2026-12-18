import type { ReactNode } from "react";

import { clsx } from "clsx";

// berberine `kit_components.facts_records`: text or a heading in a few fixed sizes. It is plain markup: UI SDK has no
// control for it. The TextContent of the catalog `shadcn-widgets@1` draws with it, so it loads no UI SDK (`ui_sdk.lazy`).

export interface TextProps {
  /** The text. It can hold a Badge, a StatusDot, or a TimeText, and no block such as a Card. */
  children?: ReactNode;
  /** 12, 14, 16, 18, or 24 points. The default is `sm`, and `base` for a heading. */
  size?: "xs" | "sm" | "base" | "lg" | "xl";
  /** Semibold. A heading is it by default. */
  heavy?: boolean;
  /** The quiet colour, for a text that helps another one. */
  muted?: boolean;
  /**
   * Makes the text a heading of this level, so a screen reader can jump to it. The level sets no size. Start with 2: the
   * header of the window has the name of the widget.
   */
  heading?: 2 | 3 | 4;
  /** Layout classes, such as a margin. With `whitespace-pre-line`, the line breaks of the text show. */
  className?: string;
}

const SIZES = { xs: "text-xs", sm: "text-sm", base: "text-base", lg: "text-lg", xl: "text-2xl" };

/**
 * Text or a heading in a few fixed sizes.
 * @match-words text, heading, title text, paragraph
 * @match-none no tag, role, or type marks a heading or text in a fixed size; h1 to h6 and p are too common.
 * @program later: programs.facts
 */
function Text({ children, heading, size = heading === undefined ? "sm" : "base", heavy = heading !== undefined, muted = false, className }: TextProps) {
  const Tag = heading === undefined ? "p" : (`h${String(heading)}` as "h2" | "h3" | "h4");
  return <Tag className={clsx("min-w-0 wrap-anywhere", SIZES[size], heavy && "font-semibold", muted && "text-muted-foreground", className)} data-brne="text">{children}</Tag>;
}

export { Text };
