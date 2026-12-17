import { type createFocusRecovery, isComposing } from "@ui-sdk/core";
import { TabsTab } from "@ui-sdk/react/tabs";
import { XIcon } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import { clsx } from "clsx";

import { reveal } from "./closable-tabs-drag.ts";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.frame`: one tab of ClosableTabs. A page uses closable-tabs.tsx, not this file.

interface ItemProps {
  tab: { value: string; label: string; hint?: string };
  index: number;
  active: boolean;
  disabled: boolean;
  /** This item moves with the pointer, another one does, or none. */
  drag: "this" | "other" | "none";
  /** The distance from its place during a drag. */
  move: number;
  renaming: boolean;
  shortcuts: string;
  onPress: (event: PointerEvent<HTMLElement>) => void;
  onKey: (event: KeyboardEvent) => void;
  onClose: () => void;
  /** The rename ends, with the new name or with null. */
  onRenamed: (label: string | null) => void;
  recovery: ReturnType<typeof createFocusRecovery<{ index: number }>>;
}

/** A tab, or the field with its name while a person renames it. @internal */
function Item({ tab, index, active, disabled, drag, move, renaming, shortcuts, onPress, onKey, onClose, onRenamed, recovery }: ItemProps) {
  const item = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => { if (name.current !== null) setCut(name.current.scrollWidth > name.current.clientWidth); }, [tab.label, renaming]);
  useLayoutEffect(() => { if (active && item.current?.parentElement) reveal(item.current.parentElement, item.current); }, [active]);

  // The neighbour gets the focus when this item goes away with it.
  const [part] = useState(() => ({ key: tab.value, props: { index } }));
  useLayoutEffect(() => { part.props = { index }; });
  useLayoutEffect(() => (item.current === null ? undefined : recovery.bind(item.current, part)), [recovery, part]);

  // The tab gets the focus after its rename. A press outside the field puts the focus somewhere else.
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!renaming && refocus.current) item.current?.querySelector<HTMLElement>("[role=tab]")?.focus();
    refocus.current = renaming;
  }, [renaming]);

  return (
    <div
      ref={item}
      className={clsx(
        "group/tab relative flex h-full shrink-0 has-focus-visible:z-1",
        drag === "this" && "z-2 cursor-grabbing",
        drag === "other" && "transition-transform duration-150 ease-out motion-reduce:transition-none",
      )}
      style={move === 0 ? undefined : { transform: `translateX(${String(move)}px)` }}
      data-brne="closable-tab"
      data-dragging={drag === "this" ? "" : undefined}
    >
      {renaming ? <Name label={tab.label} onEnd={(label, left) => { refocus.current = !left; onRenamed(label); }} /> : (
        <Tooltip text={tab.hint ?? tab.label} disabled={drag !== "none" || (tab.hint === undefined && !cut)}>
          <TabsTab
            value={tab.value}
            disabled={disabled}
            aria-keyshortcuts={shortcuts}
            onPointerDown={onPress}
            onKeyDown={onKey}
            className={clsx(
              "flex h-full max-w-44 min-w-0 items-center rounded-sm border ps-2 pe-6 text-xs font-semibold transition-colors",
              active || drag === "this" ? "border-input bg-card text-foreground brne-raised" : "border-transparent text-muted-foreground hover:text-foreground",
              "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus data-disabled:pointer-events-none data-disabled:opacity-45",
            )}
          >
            <span ref={name} className="min-w-0 truncate">{tab.label}</span>
          </TabsTab>
        </Tooltip>
      )}
      {renaming ? null : <Close disabled={disabled} onClose={onClose} />}
    </div>
  );
}

/** A list of tabs holds only tabs for a screen reader, so this button is for the pointer. The keys are on the tab. */
function Close({ disabled, onClose }: Pick<ItemProps, "disabled" | "onClose">) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      disabled={disabled}
      // The focus stays where it is, such as in the editor.
      onMouseDown={(event) => { event.preventDefault(); }}
      onClick={onClose}
      className="absolute inset-y-0 end-1 my-auto flex size-4.5 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-45"
      data-brne="closable-tab-close"
    >
      <XIcon className="size-3" />
    </button>
  );
}

interface NameProps {
  label: string;
  /** Runs one time, with the new name or with null. `left` is true when the person went away from the field. */
  onEnd: (label: string | null, left: boolean) => void;
}

/**
 * Runs `end` when the focus leaves the field. When a press in the bar did that, `end` waits for the click of the press: the
 * end of the rename moves the next tabs, and the click would miss the tab that a person pressed. Nothing outside the bar
 * moves, so a press there, such as on a Save button, finds the new name.
 */
function useLeave(field: RefObject<HTMLElement | null>, end: () => void) {
  const pressed = useRef(false);
  const waits = useRef(false);
  const latest = useRef(end);
  useLayoutEffect(() => { latest.current = end; });
  useEffect(() => {
    const finish = () => {
      if (!waits.current) return;
      waits.current = false;
      latest.current();
    };
    const down = (event: globalThis.PointerEvent) => {
      const bar = field.current?.closest("[data-brne=closable-tabs]");
      pressed.current = event.target instanceof Node && bar?.contains(event.target) === true;
    };
    const up = () => {
      pressed.current = false;
      setTimeout(finish, 0);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      // The page closed the tab in that time, and the name goes with it.
      waits.current = false;
    };
  }, [field]);
  return () => {
    if (pressed.current) waits.current = true;
    else latest.current();
  };
}

/** The field for a new name. */
function Name({ label, onEnd }: NameProps) {
  const field = useRef<HTMLInputElement>(null);
  const [first] = useState(label);
  const [text, setText] = useState(label);
  useLayoutEffect(() => {
    const dot = first.lastIndexOf(".");
    field.current?.focus();
    // The ending of a file name, such as ".md", stays.
    field.current?.setSelectionRange(0, dot > 0 ? dot : first.length);
  }, [first]);
  const end = (left: boolean) => {
    const next = text.trim();
    onEnd(next === "" || next === first ? null : next, left);
  };
  const leave = useLeave(field, () => { end(true); });
  return (
    <input
      ref={field}
      aria-label={`New name of ${first}`}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        // The field grows with the name, so the bar follows its end.
        const item = event.target.closest<HTMLElement>("[data-brne=closable-tab]");
        if (item?.parentElement) reveal(item.parentElement, item);
      }}
      spellCheck={false}
      onBlur={(event) => {
        // The window lost the focus, and the field has it again when the window comes back.
        if (document.activeElement !== event.currentTarget) leave();
      }}
      onKeyDown={(event) => {
        if (isComposing(event.nativeEvent) || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        // The Dialog or the Popover around the bar stays open.
        event.stopPropagation();
        if (event.key === "Escape") onEnd(null, false);
        else end(false);
      }}
      className="h-full max-w-44 min-w-24 rounded-sm border border-input brne-well px-2 text-xs font-semibold field-sizing-content focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus"
      data-brne="closable-tab-name"
    />
  );
}

export { Item };
