import { bindLayer } from "@ui-sdk/core";
import { Resizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { PanelRightOpenIcon, XIcon } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.frame`: one closed SplitView on the Resizable of @ui-sdk/react 0.1.0-beta.20
// (`ui_sdk.version`), a main area with a list beside it. The props are ours (`ui_sdk.surface`).

export interface SplitViewProps {
  /** The name of the side, such as "History". It shows above the side, and on the button that opens it. */
  label: string;
  /** The list at the right side. It stays mounted while it is closed, so a field in it keeps its text. */
  side: ReactNode;
  /** The main area. */
  children?: ReactNode;
  /**
   * Whether the side is open in a narrow window, which is less than 480 points wide. There the side lies over the main
   * area. In a wide window it always shows beside the main area, and this prop changes nothing. With `open`, the page
   * owns the state. Without it, the part owns it and starts with `defaultOpen`.
   */
  open?: boolean;
  defaultOpen?: boolean;
  /**
   * Runs when a person opens or closes the side in a narrow window, and with false when a window with an open side gets
   * wide. The close button, Escape, and a press outside close the side. A choice in it does not: set `open` to false then.
   */
  onOpenChange?: (open: boolean) => void;
  /**
   * Takes away the space around the main area, for an editor or a canvas that fills it. A control needs 5 points to the edge
   * for its focus mark, so give it a margin then.
   */
  flush?: boolean;
  /**
   * Layout classes of the outer element. It fills the height of its parent, so put it in a Page with `flush`, or give it a
   * height, such as `h-80`. A person can drag the line between the areas in a wide window. The part does not store the width.
   */
  className?: string;
}

/** A SplitView with less than this width, in pixels, has no room for both areas. */
const NARROW = 480;
const SCROLL = "min-h-0 min-w-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

interface Parts {
  root: RefObject<HTMLElement | null>;
  list: RefObject<HTMLElement | null>;
  opener: RefObject<HTMLElement | null>;
  closer: RefObject<HTMLElement | null>;
}

/** Measures the part, and keeps the focus in it when the side opens, closes, or gets its own place. */
function useSide({ root, list, opener, closer }: Parts, isOpen: boolean, change: (open: boolean) => void) {
  // Null before the first measure. The side is closed until then, so it does not slide away when the page loads.
  const [width, setWidth] = useState<"narrow" | "wide" | null>(null);
  const narrow = width !== "wide";
  /** The side lies over the main area. */
  const over = width === "narrow" && isOpen;
  const latest = useRef({ change, over, width });
  useLayoutEffect(() => { latest.current = { change, over, width }; });

  /** The focus was in the part before the last measure, and a part of it can go away. */
  const held = useRef(false);
  useLayoutEffect(() => {
    const box = root.current;
    if (box === null) return;
    const measure = () => {
      const next = box.clientWidth < NARROW ? "narrow" : "wide";
      if (next === latest.current.width) return;
      held.current = box.contains(document.activeElement);
      if (latest.current.over) latest.current.change(false);
      setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => { observer.disconnect(); };
  }, [root]);

  const before = useRef({ over, width });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { over, width };
    if (was.width === null) return;
    if (over && !was.over) {
      closer.current?.focus();
      return;
    }
    const at = document.activeElement;
    // The focus was in a side that closed, or on a button that went away.
    const lost = (narrow && list.current?.contains(at) === true) || (held.current && at === document.body);
    held.current = false;
    if (lost) (narrow ? opener.current : list.current)?.focus();
  }, [list, opener, closer, over, width, narrow]);

  useEffect(() => {
    if (!over || list.current === null) return;
    return bindLayer(list.current, { modal: true, onDismiss: () => { latest.current.change(false); } });
  }, [list, over]);
  return { narrow, over };
}

/**
 * A main area with a side at its right, such as a history, that lies over the main area in a narrow window.
 * @match-words split view, resizable panes, side by side panes, divider drag
 * @match-none no tag, role, or type marks a split; it needs drag and pointer handler analysis.
 * @program later: programs.frame
 */
function SplitView({ label, side, children, open, defaultOpen = false, onOpenChange, flush = false, className }: SplitViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = open ?? own;
  const change = (next: boolean) => {
    if (open === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  const { narrow, over } = useSide({ root, list, opener, closer }, isOpen, change);
  return (
    <Resizable ref={root} className={clsx("relative h-full min-h-0 w-full min-w-0 overflow-clip", className)} data-brne="split-view">
      <ResizablePanel defaultSize={65} minSize={40} className={clsx("flex flex-col", narrow && "flex-auto!")} data-brne="split-view-main">
        <div inert={over} className="flex min-h-0 flex-1 flex-col">
          {narrow ? (
            <div className="flex shrink-0 justify-end px-3 pt-2 pb-1">
              <Button ref={opener} variant="outline" size="sm" aria-expanded={isOpen} aria-controls={id} onClick={() => { change(true); }} data-brne="split-view-open">
                <PanelRightOpenIcon aria-hidden="true" />{label}
              </Button>
            </div>
          ) : null}
          <div className={clsx(SCROLL, !flush && "p-3", !flush && narrow && "pt-1.5")}>{children}</div>
        </div>
      </ResizablePanel>
      {narrow ? null : (
        <ResizableHandle
          aria-label={`Resize ${label}`}
          className="relative z-1 my-1.5 w-px bg-input transition-colors focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus data-dragging:bg-focus data-hovering:bg-focus"
          data-brne="split-view-handle"
        />
      )}
      {over ? <div aria-hidden="true" className="absolute inset-0 z-2 bg-backdrop" /> : null}
      <ResizablePanel
        defaultSize={35}
        minSize={25}
        className={clsx(
          "flex flex-col",
          narrow && "absolute inset-y-0 end-0 z-3 w-[85%] max-w-72 border-s border-input bg-card brne-raised transition-[translate] duration-150 motion-reduce:transition-none",
          // The SplitView cuts off the closed side, with its shadow.
          narrow && !over && "translate-x-[calc(100%+4px)]",
        )}
        data-brne="split-view-side"
      >
        <aside ref={list} id={id} aria-label={label} inert={narrow && !over} tabIndex={-1} className="flex min-h-0 flex-1 flex-col focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
          <div className="flex h-9 shrink-0 items-center gap-2 ps-3 pe-2">
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-muted-foreground">{label}</span>
            {narrow ? (
              <Tooltip text={`Close ${label}`}><Button ref={closer} variant="ghost" size="icon-xs" onClick={() => { change(false); }} data-brne="split-view-close"><XIcon aria-hidden="true" /></Button></Tooltip>
            ) : null}
          </div>
          <div className={clsx(SCROLL, "px-3 pt-1.5 pb-3")}>{side}</div>
        </aside>
      </ResizablePanel>
    </Resizable>
  );
}

export { SplitView };
