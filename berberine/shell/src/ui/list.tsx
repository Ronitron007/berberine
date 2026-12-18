import type { MouseEvent, ReactNode } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

// berberine `kit_components.facts_records`: a list of rows with thin lines. It is plain markup: the Listbox of UI SDK is
// for a choice, and this list is for reading. The List of the catalog `shadcn-widgets@1` keeps its own markup: it holds any
// node of a program, and a wrapper around each node would take the state of the node away when the list grows.

export interface ListProps {
  /** The accessible name, such as "Open tickets". It does not show. */
  label?: string;
  /** ListRows. Put any other part in an `<li>` of your own. With no row, show an Empty in place of the List. */
  children?: ReactNode;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

export interface ListRowProps {
  /** The name of the item. With `onPress`, it is also the name of the button, so each row needs its own. */
  title: string;
  /** A quiet text below the title. It can hold a TimeText or a StatusDot, and no control: put a control in `trailing`. */
  note?: ReactNode;
  /** The mark at the start: an icon, an Avatar, a StatusDot, or a Checkbox. */
  leading?: ReactNode;
  /**
   * The end of the row: a short text, a TimeText, a Badge, or a small Button. It takes at most half of the row. More than one
   * part goes on in the next line, and a Badge with many words is cut off. Keep the label of a Button under 20 letters, or
   * use an icon: a longer one runs over the title.
   */
  trailing?: ReactNode;
  /**
   * Makes the whole row a button. A slot with a control in it, such as a Button, does not press the row: that control works
   * alone. A slot with no control presses the row.
   */
  onPress?: () => void;
  /** The row is the open one, such as beside its detail. The parent sets it after `onPress`. */
  selected?: boolean;
  /** Wraps a long title and a long note. Without it, each one takes one line and is cut off. */
  wrap?: boolean;
  /** Layout classes of the row. */
  className?: string;
}

/**
 * A list of items of one kind.
 * @match-words list, item list, rows of items, simple list
 * @match-none no tag, role, or type marks a list of items reliably; ul and div lists vary too much.
 * @program later: programs.facts
 */
function List({ label, children, className }: ListProps) {
  return <ul aria-label={label} className={clsx("flex min-w-0 flex-col divide-y divide-border [&>*]:min-w-0", className)} data-brne="list">{children}</ul>;
}

const CONTROL = "a[href], button, input, select, textarea, [tabindex], [contenteditable]";

/** One item of a List. */
function ListRow({ title, note, leading, trailing, onPress, selected = false, wrap = false, className }: ListRowProps) {
  const line = wrap ? "block wrap-anywhere" : "block truncate";
  const current = selected ? "true" : undefined;
  const text = (
    <span className={clsx("col-start-2 min-w-0 py-2", nothing(leading) && "ps-2.5", nothing(trailing) && "pe-2.5")}>
      <span className={clsx(line, "text-sm")} title={wrap ? undefined : title}>{title}</span>
      {nothing(note) ? null : <span className={clsx(line, "text-xs text-muted-foreground")}>{note}</span>}
    </span>
  );
  const press = onPress === undefined ? undefined : (event: MouseEvent<HTMLElement>) => {
    const slot = event.currentTarget;
    // The event of a popup comes up through React, also when the popup is not in the slot.
    if (slot.contains(event.target as Node) && slot.querySelector(CONTROL) === null) onPress();
  };
  const slot = (part: ReactNode, name: string, classes: string) => nothing(part) ? null : (
    <span onClick={press} className={clsx("relative z-1 row-start-1 flex min-h-9 min-w-0 items-center py-2 not-has-[button]:text-muted-foreground [&>time]:text-muted-foreground [&>svg:not([class*='size-'])]:size-4", wrap && "self-start", classes)} data-brne={name}>{part}</span>
  );
  const box = "col-span-full row-start-1 grid min-h-10 min-w-0 grid-cols-subgrid items-center";
  return (
    <li
      aria-current={onPress === undefined ? current : undefined}
      className={clsx(
        "group/row relative isolate grid grid-cols-[auto_minmax(0,1fr)_fit-content(50%)] items-center has-focus-visible:z-1",
        // The bar marks the row for a person who does not see the fill.
        selected && "brne-well after:absolute after:inset-y-1 after:start-0 after:w-1 after:rounded-xs after:border after:border-primary-border after:bg-primary",
        className,
      )}
      data-brne="list-row"
    >
      {slot(leading, "list-row-leading", "col-start-1 px-2.5")}
      {/* The button fills the row, and the slots lie on it: a button can not hold a button. */}
      {onPress === undefined ? <div className={box}>{text}</div> : (
        <button
          type="button"
          aria-current={current}
          onClick={onPress}
          className={clsx(box, "rounded-sm text-start transition-colors group-hover/row:bg-accent active:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus")}
          data-brne="list-row-button"
        >
          {text}
        </button>
      )}
      {slot(trailing, "list-row-trailing", "col-start-3 flex-wrap justify-end gap-1.5 px-2.5 text-xs wrap-anywhere [&>*]:max-w-full")}
    </li>
  );
}

export { List, ListRow };
