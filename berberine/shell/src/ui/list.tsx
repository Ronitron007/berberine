import type { MouseEvent, ReactNode } from "react";

import { clsx } from "clsx";

import { CONTROL } from "../skin/controls.ts";
import { Opening, useArrival } from "./arrival.ts";
import { nothing } from "./slot.ts";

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
 * @program List, ListRow
 */
function List({ label, children, className }: ListProps) {
  return <ul aria-label={label} className={clsx("brne-rows flex min-w-0 flex-col divide-y-(length:--brne-between,var(--brne-divider-thick,1px)) divide-border [&>*]:min-w-0", className)} data-brne="list"><Opening>{children}</Opening></ul>;
}

const ROUND = "[--brne-round:var(--brne-corner,var(--brne-held-corner,var(--brne-top,var(--brne-row-corner,var(--brne-base-corner)))_var(--brne-top,var(--brne-row-corner,var(--brne-base-corner)))_var(--brne-bottom,var(--brne-row-corner,var(--brne-base-corner)))_var(--brne-bottom,var(--brne-row-corner,var(--brne-base-corner)))))] rounded-(--brne-round)";

/** One item of a List. */
function ListRow({ title, note, leading, trailing, onPress, selected = false, wrap = false, className }: ListRowProps) {
  const arrival = useArrival();
  const line = wrap ? "block wrap-anywhere" : "block truncate";
  const current = selected ? "true" : undefined;
  const text = (
    <span className={clsx("col-start-2 min-w-0 py-[min(--spacing(2),calc((var(--brne-row-height,--spacing(10))-1.25rem)/2))]", nothing(leading) && "ps-(--brne-row-start,var(--brne-row-side,--spacing(2.5)))", nothing(trailing) && "pe-(--brne-row-end,var(--brne-row-side,--spacing(2.5)))")}>
      <span className={clsx(line, "brne-text-body")} title={wrap ? undefined : title}>{title}</span>
      {nothing(note) ? null : <span className={clsx(line, "mt-(--brne-row-lines,0px) brne-text-caption text-muted-foreground")}>{note}</span>}
    </span>
  );
  const press = onPress === undefined ? undefined : (event: MouseEvent<HTMLElement>) => {
    const slot = event.currentTarget;
    if (slot.contains(event.target as Node) && slot.querySelector(CONTROL) === null) onPress();
  };
  const slot = (part: ReactNode, name: string, classes: string) => nothing(part) ? null : (
    <span onClick={press} className={clsx("relative z-1 row-start-1 flex min-h-[min(--spacing(9),var(--brne-row-height,--spacing(10)))] min-w-0 items-center py-[min(--spacing(2),calc((var(--brne-row-height,--spacing(10))-1.25rem)/2))] not-has-[button]:text-muted-foreground [&>time]:text-muted-foreground [&>svg:not([class*='size-'])]:size-(--brne-icon-normal,--spacing(4))", wrap && "self-start", classes)} data-brne={name}>{part}</span>
  );
  const box = "col-span-full row-start-1 grid min-h-(--brne-row-height,--spacing(10)) min-w-0 grid-cols-subgrid items-center";
  return (
    <li
      aria-current={onPress === undefined ? current : undefined}
      className={clsx(
        arrival,
        "relative isolate [--brne-held-corner:var(--brne-corner)] grid grid-cols-[auto_minmax(0,1fr)_fit-content(50%)] items-center [--brne-base-corner:0px] [--brne-top:initial] [--brne-bottom:initial] first:[--brne-top:var(--brne-row-outer)] last:[--brne-bottom:var(--brne-row-outer)] not-last:not-forced-colors:[border-image:linear-gradient(to_right,transparent_var(--brne-divider-inset),var(--border)_0)_0_0_1_0] has-focus-visible:z-1 brne-flat",
        ROUND,
        selected && "after:absolute after:inset-y-1 after:start-0 after:w-1 after:rounded-xs after:border after:border-primary-border after:bg-primary",
        className,
      )}
      data-chosen={selected ? "" : undefined}
      data-brne="list-row"
    >
      {slot(leading, "list-row-leading", "col-start-1 ps-(--brne-row-start,var(--brne-row-side,--spacing(2.5))) pe-(--brne-row-gap,var(--brne-row-side,--spacing(2.5)))")}
      {onPress === undefined ? <div className={box}>{text}</div> : (
        <button
          type="button"
          aria-current={current}
          data-covers=""
          onClick={onPress}
          className={clsx(box, ROUND, "[--brne-base-corner:var(--dsw-radius-sm)] text-start transition-colors brne-flat focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus")}
          data-brne="list-row-button"
        >
          {text}
        </button>
      )}
      {slot(trailing, "list-row-trailing", "col-start-3 flex-wrap justify-end gap-1.5 ps-(--brne-row-trail,var(--brne-row-gap,var(--brne-row-side,--spacing(2.5)))) pe-(--brne-row-end,var(--brne-row-side,--spacing(2.5))) brne-text-caption wrap-anywhere [&>*]:max-w-full")}
    </li>
  );
}

export { List, ListRow };
