import { announce, bindDrag } from "@ui-sdk/core";
import { type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

// berberine `kit_components.frame`: the drag of ClosableTabs. A page uses closable-tabs.tsx, not this file. The pointer
// comes from the `bindDrag` of @ui-sdk/core 0.1.0-beta.20. Its `createReorder` scrolls the page below the bar when the
// pointer leaves the bar, so the places, the mark, and the scroll are here.

/** The tab that a person drags: its distance from its place, its new index, its width with the gap, and where it will land. */
export interface Drag { value: string; by: number; to: number; room: number; slot: { left: number; width: number } }

/** The pixels of a move that make a press a drag. */
const DRAG_START = 4;
/** A drag this near to an end of the bar scrolls it, at most SCROLL pixels in a ms. */
const EDGE = 32;
const SCROLL = 0.7;
/** The room between a tab and an end of the bar. The focus mark of the tab needs 5 pixels of it. */
const ROOM = 6;

export const itemsOf = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>(":scope > [data-brne=closable-tab]")];

/** Scrolls the bar, and nothing around it, until the whole item shows. */
export function reveal(list: HTMLElement, item: HTMLElement) {
  const end = item.offsetLeft + item.offsetWidth + ROOM - list.clientWidth;
  list.scrollLeft = Math.min(item.offsetLeft - ROOM, Math.max(end, list.scrollLeft));
}

/** How far the item at `index` moves: the one at `from` follows the pointer, and the others make room for it. */
export function shift(index: number, from: number, { by, to, room }: Drag) {
  if (index === from) return by;
  if (index > from && index <= to) return -room;
  return index < from && index >= to ? room : 0;
}

/** Where the item lands when its left side is at `x` in the window. The places count no transform, so they stay during the drag. */
function measure(list: HTMLElement, item: HTMLElement, value: string, x: number): Drag {
  const items = itemsOf(list);
  const from = items.indexOf(item);
  const width = item.offsetWidth;
  const end = (one: HTMLElement) => one.offsetLeft + one.offsetWidth;
  const middle = (one: HTMLElement) => one.offsetLeft + one.offsetWidth / 2;
  const last = items.at(-1) ?? item;
  const left = Math.max(ROOM, Math.min(end(last) - width, x - list.getBoundingClientRect().left + list.scrollLeft));
  const to = from
    + items.slice(from + 1).filter((one) => left + width > middle(one)).length
    - items.slice(0, from).filter((one) => left < middle(one)).length;
  const at = items[to] ?? item;
  return {
    value, to, by: left - item.offsetLeft, room: width + Number.parseFloat(getComputedStyle(list).columnGap),
    slot: { left: to > from ? end(at) - width : at.offsetLeft, width },
  };
}

/** Runs `change`, and lets each item glide from its old place to its new one. */
function glide(list: HTMLElement, change: () => void) {
  const was = itemsOf(list).map((one) => [one, one.getBoundingClientRect().left] as const);
  flushSync(change);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const [one, left] of was) {
    const by = left - one.getBoundingClientRect().left;
    if (by !== 0) one.animate([{ transform: `translateX(${String(by)}px)` }, { transform: "none" }], { duration: 150, easing: "ease-out" });
  }
}

interface Session {
  /** Ends the drag, and the tab goes back. */
  stop: () => void;
  /** Reads the places again, after a scroll or a change of the tabs. */
  place: () => void;
}

/** Follows the pointer after a press on `item`. `show` gets each state of the drag, and null at its end. */
function startDrag(list: HTMLElement, item: HTMLElement, value: string, press: globalThis.PointerEvent, show: (drag: Drag | null) => void, drop: (index: number) => void): Session {
  const start = press.clientX;
  const grab = start - item.getBoundingClientRect().left;
  let x = start;
  // A press can start near an end. That end scrolls after the pointer went on toward it, or was away from it.
  const awake = { start: false, end: false };
  let now: Drag | null = null;
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    unbind();
    now = null;
    show(null);
  };
  const place = () => {
    if (now === null) return;
    // The page closed the tab.
    if (!item.isConnected) { stop(); return; }
    now = measure(list, item, value, x - grab);
    show(now);
  };
  const scroll = (time: number, last = time) => {
    const { left, right } = list.getBoundingClientRect();
    const near = { start: Math.min(0, x - left - EDGE), end: Math.max(0, x - right + EDGE) };
    awake.start ||= x < start || near.start === 0;
    awake.end ||= x > start || near.end === 0;
    const depth = (awake.start ? near.start : 0) + (awake.end ? near.end : 0);
    list.scrollLeft += Math.sign(depth) * Math.ceil(SCROLL * (time - last) * Math.min(1, Math.abs(depth) / EDGE));
    frame = requestAnimationFrame((next) => { scroll(next, time); });
  };
  const unbind = bindDrag(item, press, {
    threshold: DRAG_START,
    cancelOnEscape: true,
    onStart: () => {
      now = measure(list, item, value, x - grab);
      frame = requestAnimationFrame(scroll);
    },
    onMove: (sample) => {
      x = sample.x;
      place();
    },
    onEnd: (_event, canceled) => {
      const to = now?.to;
      if (to === undefined) return;
      glide(list, () => {
        stop();
        if (!canceled) drop(to);
      });
    },
  });
  return { stop, place };
}

/** The moves of the tabs, with the pointer and with the keys. With no `onMove`, no tab moves. A drag that ends at its own place is a press. */
export function useTabDrag(list: RefObject<HTMLElement | null>, tabs: readonly { value: string; label: string }[], onOpen: (value: string) => void, onMove: ((value: string, index: number) => void) | undefined) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const session = useRef<Session | null>(null);
  const moved = useRef<{ value: string; index: number } | null>(null);
  // The end of a drag reads the tabs of that moment.
  const latest = useRef({ tabs, onOpen, onMove });
  useLayoutEffect(() => { latest.current = { tabs, onOpen, onMove }; });

  const order = tabs.map((tab) => tab.value).join("\n");
  useLayoutEffect(() => {
    const now = latest.current.tabs;
    const { value, index } = moved.current ?? { value: "", index: -1 };
    moved.current = null;
    if (list.current !== null && now[index]?.value === value) {
      const item = itemsOf(list.current)[index];
      if (item !== undefined) reveal(list.current, item);
      announce(`${now[index].label}, ${String(index + 1)} of ${String(now.length)}`);
    }
    // The page can change the tabs during a drag.
    session.current?.place();
  }, [list, order]);
  const movable = onMove !== undefined;
  useEffect(() => { if (!movable) session.current?.stop(); }, [movable]);
  useEffect(() => () => { session.current?.stop(); }, []);

  const moveTo = (value: string, index: number) => {
    const now = latest.current.tabs;
    const move = latest.current.onMove;
    if (move === undefined || index < 0 || index >= now.length || now[index]?.value === value) return;
    moved.current = { value, index };
    move(value, index);
  };
  return {
    drag,
    moveTo,
    /** The bar scrolled. */
    place: () => { session.current?.place(); },
    press: (event: PointerEvent<HTMLElement>, value: string) => {
      const item = event.currentTarget.closest<HTMLElement>("[data-brne=closable-tab]");
      if (!movable || event.button !== 0 || list.current === null || item === null) return;
      session.current?.stop();
      session.current = startDrag(list.current, item, value, event.nativeEvent, setDrag, (index) => {
        if (latest.current.tabs[index]?.value === value) latest.current.onOpen(value);
        else moveTo(value, index);
      });
    },
  };
}
