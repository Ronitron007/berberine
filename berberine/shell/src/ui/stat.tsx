import type { ReactNode } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

// berberine `kit_components.facts_records`: one key number. It is plain markup: UI SDK has no control for it. The Stat of
// the catalog `shadcn-widgets@1` draws with it, so it loads no UI SDK (`ui_sdk.lazy`).

export interface StatProps {
  /** What the number counts, such as "Steps". It takes one line. */
  label: string;
  /** The number, as it must show: the Stat adds no commas and rounds nothing. A long value is cut off, so give "1.2M" for 1234567. */
  value: string | number;
  /** A short unit after the number, such as "kg". */
  unit?: string;
  /** How the number changed, with its sign, such as "+340" or "-2%". */
  change?: string;
  /** The colour of the change. The Stat can not know if more is good, so the default has no colour. */
  changeTone?: "default" | "success" | "warning" | "destructive";
  /** A short text below the number. With a change, it goes on after it, such as "since yesterday". */
  note?: ReactNode;
  /** `hero` is for the one number that the widget is about. In a window of 320 points it has room for 7 characters. */
  size?: "default" | "lg" | "hero";
  /** Layout classes, such as a width. */
  className?: string;
}

const SIZES = { default: "text-2xl", lg: "text-4xl", hero: "text-6xl leading-tight" };
const TONES = { default: "text-foreground", success: "text-success", warning: "text-warning", destructive: "text-destructive-text" };

/**
 * One key number with its label, its unit, and how it changed.
 * @match-words key number, metric, kpi, big number
 * @match-none no tag, role, or type marks a number with its label.
 * @program Stat
 */
function Stat({ label, value, unit, change, changeTone = "default", note, size = "default", className }: StatProps) {
  const number = <strong className={clsx(SIZES[size], "font-semibold tabular-nums truncate")} data-brne="stat-value">{String(value)}</strong>;
  return (
    <div className={clsx("flex flex-col gap-0.5 min-w-0", className)} data-brne="stat">
      <span className="text-xs text-muted-foreground truncate">{label}</span>
      {unit === undefined ? number : (
        <span className="flex min-w-0 items-baseline gap-1">
          {number}
          <span className={clsx("shrink-0 text-muted-foreground", size === "default" ? "text-sm" : "text-lg")} data-brne="stat-unit">{unit}</span>
        </span>
      )}
      {change === undefined && nothing(note) ? null : (
        <span className="text-xs text-muted-foreground">
          {change === undefined ? null : <span className={clsx("font-semibold tabular-nums", TONES[changeTone])} data-brne="stat-change">{change}</span>}
          {change === undefined || nothing(note) ? null : " "}
          {note}
        </span>
      )}
    </div>
  );
}

export { Stat };
