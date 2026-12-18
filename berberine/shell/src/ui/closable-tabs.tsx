import { createFocusRecovery } from "@ui-sdk/core";
import { Tabs, TabsList } from "@ui-sdk/react/tabs";
import { PlusIcon } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type RefObject, useId, useRef, useState } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { itemsOf, reveal, shift, useTabDrag } from "./closable-tabs-drag.ts";
import { Item } from "./closable-tabs-item.tsx";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.frame`: one closed ClosableTabs on the Tabs of @ui-sdk/react 0.1.0-beta.20
// (`ui_sdk.version`), the open files of an editor. UI SDK has no tab that closes. The drag is in closable-tabs-drag.ts,
// and one tab is in closable-tabs-item.tsx. The props are ours (`ui_sdk.surface`).

export interface ClosableTab {
  /** What names the tab for the page, such as the path of its file. No other tab has it, and it stays the same while the tab is open. */
  value: string;
  /** The name on the tab, such as the name of the file. A long name is cut off. */
  label: string;
  /** The text of the tooltip, such as the full path. Without it, a tooltip shows only a name that is cut off. */
  hint?: string;
}

export interface ClosableTabsProps {
  /** The accessible name of the bar, such as "Open files". It does not show. */
  label: string;
  /** The open tabs, in their order. With no tab, only the add button shows. */
  tabs: readonly ClosableTab[];
  /** The `value` of the active tab, or null. The bar scrolls to a new active tab. It draws no file: show the file below the bar. */
  value: string | null;
  /** Runs when a person opens another tab. The arrow keys only move the focus between the tabs, and Enter opens the tab. */
  onValueChange: (value: string) => void;
  /**
   * Runs on the close button of a tab, and on Delete or Backspace. Take the tab out of `tabs`, and set `value` to `next`:
   * the tab that takes its place when the active tab closes, or null after the last tab. To ask first, such as for a
   * file that is not saved, keep the tab until the answer.
   */
  onClose: (value: string, next: string | null) => void;
  /** Adds a plus button after the tabs. Add a tab to `tabs`, and set `value` to it. */
  onAdd?: () => void;
  /** The name of the plus button. The default is "New tab". */
  addLabel?: string;
  /**
   * Lets a person rename a tab in place, with a double-click or F2. Enter, Tab, and a press outside keep the new name, and
   * Escape cancels. It runs only with a new name, with no spaces at its ends. Set the new `label` at once. To refuse the
   * name, keep the old `label`: it then shows again. The tab shows no reason, so show it in an Alert.
   */
  onRename?: (value: string, label: string) => void;
  /**
   * Lets a person drag a tab to a new place, or move it with Option (Alt) and an arrow key. Escape cancels a drag. `index`
   * is the new place of the tab in `tabs`, from 0. Set the new order at once: with a later answer of the host, the tab
   * goes back until then. A tab can not leave the bar.
   */
  onMove?: (value: string, index: number) => void;
  /** Turns off the bar. A person can still reach the tabs and read their names. */
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. A bar that is too short for its tabs scrolls. */
  className?: string;
}

/** Option (Alt) with one of these keys moves a tab so many places. */
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

const tabOf = (item: HTMLElement | undefined) => item?.querySelector<HTMLElement>("[role=tab]");

/** Gives the focus of a tab that goes away to the tab that takes its place, or to the plus button. */
function useRecovery(root: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>) {
  const [recovery] = useState(() => createFocusRecovery<{ index: number }>({
    fallback: (lost) => {
      const items = list.current === null ? [] : itemsOf(list.current);
      return tabOf(items[lost.props.index] ?? items.at(-1)) ?? root.current?.querySelector<HTMLElement>("[data-brne=closable-tabs-add]") ?? root.current ?? undefined;
    },
  }));
  return recovery;
}

/** The first press of a double-click can scroll the bar, and then the second press is on another tab. That press does nothing. */
function useDoubleClick(tabs: readonly ClosableTab[], onDoubleClick: (value: string) => void) {
  const pressed = useRef<string | null>(null);
  return {
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      const target = event.target as HTMLElement;
      const item = target.closest<HTMLElement>("[data-brne=closable-tab]");
      const on = item === null || tabOf(item)?.contains(target) !== true ? null : tabs[itemsOf(event.currentTarget).indexOf(item)]?.value ?? null;
      if (event.detail < 2) pressed.current = on;
      else if (on !== pressed.current) event.stopPropagation();
    },
    onDoubleClick: () => { if (pressed.current !== null) onDoubleClick(pressed.current); },
  };
}

/**
 * The open files of an editor, as a row of tabs that a person can close, add, rename, and move.
 * @match-words file tabs, rename tab, closable tabs, open files tabs
 * @match-none its tabs and close buttons look like plain buttons; telling them apart needs the labels and handlers.
 * @program later: programs.frame
 */
function ClosableTabs({ label, tabs, value, onValueChange, onClose, onAdd, addLabel = "New tab", onRename, onMove, disabled = false, className }: ClosableTabsProps) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const keys = useId();
  const active = tabs.some((tab) => tab.value === value) ? value : null;
  const recovery = useRecovery(root, list);
  const open = (next: string | null) => { if (next !== null && next !== active) onValueChange(next); };
  const { drag, moveTo, place, press } = useTabDrag(list, tabs, open, disabled ? undefined : onMove);
  const from = tabs.findIndex((tab) => tab.value === drag?.value);

  const [renaming, setRenaming] = useState<string | null>(null);
  const rename = (key: string) => { if (!disabled && onRename !== undefined) setRenaming(key); };
  if (renaming !== null && (disabled || onRename === undefined || tabs.every((tab) => tab.value !== renaming))) setRenaming(null);
  const doubleClick = useDoubleClick(tabs, rename);

  const close = (key: string, index: number) => {
    onClose(key, key === active ? (tabs[index + 1] ?? tabs[index - 1])?.value ?? null : active);
  };
  const onKey = (event: KeyboardEvent, key: string, index: number) => {
    const step = STEPS[event.key];
    const closes = event.key === "Delete" || event.key === "Backspace";
    if (event.metaKey || event.ctrlKey || event.shiftKey || (event.altKey ? step === undefined : !closes && event.key !== "F2")) return;
    // In a browser, Alt with an arrow key also goes back and forward.
    event.preventDefault();
    if (step !== undefined) { if (drag === null) moveTo(key, index + step); }
    else if (!closes) rename(key);
    else if (!disabled && !event.repeat) close(key, index);
  };

  const shortcuts = ["Delete", ...(onRename === undefined ? [] : ["F2"]), ...(onMove === undefined ? [] : ["Alt+ArrowLeft", "Alt+ArrowRight"])].join(" ");
  const bar = (
    <TabsList
      ref={list}
      aria-label={label}
      aria-describedby={keys}
      {...doubleClick}
      onScroll={place}
      onWheel={(event) => { if (event.deltaX === 0) event.currentTarget.scrollLeft += event.deltaY; }}
      onFocus={(event) => {
        const item = event.target.closest<HTMLElement>("[data-brne=closable-tab]");
        // A press must not move the tab away from the pointer.
        if (item !== null && event.target.matches(":focus-visible")) reveal(event.currentTarget, item);
      }}
      // The list is higher than its well, so that it does not cut off the focus mark.
      className="relative -my-1 flex h-[38px] gap-0.5 overflow-x-auto overflow-y-hidden px-1.5 py-1.5 select-none [scrollbar-width:none]"
      data-brne="closable-tabs-list"
    >
      {drag === null ? null : <span aria-hidden="true" className="absolute inset-y-1 rounded-sm border-2 border-dashed border-focus" style={drag.slot} data-brne="closable-tabs-mark" />}
      {tabs.map((tab, index) => (
        <Item
          key={tab.value}
          {...{ tab, index, disabled, shortcuts, recovery }}
          active={tab.value === active}
          drag={drag === null ? "none" : index === from ? "this" : "other"}
          move={drag === null ? 0 : shift(index, from, drag)}
          renaming={renaming === tab.value}
          onPress={(event) => { press(event, tab.value); }}
          onKey={(event) => { onKey(event, tab.value, index); }}
          onClose={() => { close(tab.value, index); }}
          onRenamed={(next) => { setRenaming(null); if (next !== null) onRename?.(tab.value, next); }}
        />
      ))}
    </TabsList>
  );
  return (
    <Tabs ref={root} value={active} onValueChange={open} activation="manual" tabIndex={-1} className={clsx("flex h-8 min-w-0 items-center gap-1", className)} data-brne="closable-tabs">
      {tabs.length === 0 ? null : <div className="h-8 min-w-0 rounded-md border border-input brne-well">{bar}<KeyHelp id={keys} rename={onRename !== undefined} move={onMove !== undefined} /></div>}
      {onAdd === undefined ? null : <Tooltip text={addLabel}><Button variant="ghost" size="icon-sm" onClick={onAdd} disabled={disabled} data-brne="closable-tabs-add"><PlusIcon aria-hidden="true" /></Button></Tooltip>}
    </Tabs>
  );
}

/** A screen reader reads the keys with the name of the bar. */
function KeyHelp({ id, rename, move }: { id: string; rename: boolean; move: boolean }) {
  return <span id={id} hidden>Delete closes a tab.{rename ? " F2 renames it." : ""}{move ? " Option or Alt with an arrow key moves it." : ""}</span>;
}

export { ClosableTabs };
