import type { ReactNode } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

// berberine `kit_components.facts_records`: pairs of a small label and a value, as a list of terms. It is plain markup: UI
// SDK has no control for it.

export interface KeyValueProps {
  /**
   * The pairs, in their order. A value can be a text, or a part such as a Badge. A pair with `null`, `undefined`,
   * `true`, or `false` is left out, and 0 shows. For a yes or a no, and for a missing value, give a text such as "None".
   */
  items: readonly { label: string; value: ReactNode }[];
  /** Layout classes, such as a width. */
  className?: string;
}

/**
 * Facts about one thing. For the same facts about many things, use a Table.
 * @match-words key value, facts list, details list, property list
 * @match-none no tag, role, or type marks a key and value pair; it is a styled div or dl.
 * @program later: programs.facts
 */
function KeyValue({ items, className }: KeyValueProps) {
  const shown = items.filter((item) => !nothing(item.value));
  if (shown.length === 0) return null;
  return (
    <dl className={clsx("grid min-w-0 grid-cols-[fit-content(40%)_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5", className)} data-brne="key-value">
      {shown.map((item, index) => (
        <div key={index} className="contents">
          <dt className="text-xs text-muted-foreground wrap-anywhere">{item.label}</dt>
          <dd className="min-w-0 text-sm wrap-anywhere">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export { KeyValue };
