import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const PART = "[data-brne=image-upload]";
const TYPED_IN = "input:not([type=file]), textarea, [contenteditable]:not([contenteditable=false])";

const depth = (node: Node | null): number => node === null ? 0 : 1 + depth(node.parentNode);

function shared(part: Element, target: Node): number {
  let around: Element | null = part;
  while (around !== null && !around.contains(target)) around = around.parentElement;
  return depth(around);
}

/** The part that stands nearest to the place of the paste. Of two parts that stand equally near, the first one. */
function nearest(target: Node): Element | undefined {
  const open = [...document.querySelectorAll(PART)].filter((part) => !part.hasAttribute("data-disabled") && part.checkVisibility());
  return open.map((part) => ({ part, near: shared(part, target) })).toSorted((a, b) => b.near - a.near)[0]?.part;
}

/** A file from the Finder brings its name as text. That is a text of its own only where a person types. */
function hasText(event: ClipboardEvent, files: readonly File[]): boolean {
  const text = (event.clipboardData?.getData("text/plain") ?? "").trim();
  if (text === "") return false;
  const typing = event.target instanceof Element && event.target.closest(TYPED_IN) !== null;
  return typing || !text.split(/[\r\n]+/u).every((line) => files.some((file) => file.name === line.trim()));
}

/**
 * Gives the pasted files to one part of the page, never when the clipboard has text, and only when one is an image: the
 * rest of the page can want another file.
 */
export function usePaste(part: RefObject<HTMLElement | null>, onFiles: (files: File[]) => void): void {
  const latest = useRef(onFiles);
  useLayoutEffect(() => { latest.current = onFiles; });
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const files = [...event.clipboardData?.files ?? []];
      if (files.length === 0 || !(event.target instanceof Node) || nearest(event.target) !== part.current) return;
      if (hasText(event, files)) {
        if (part.current.contains(event.target)) event.stopImmediatePropagation();
        return;
      }
      if (!files.some((file) => file.type.startsWith("image/"))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      latest.current(files);
    };
    window.addEventListener("paste", paste, true);
    return () => { window.removeEventListener("paste", paste, true); };
  }, [part]);
}

/** Whether the page has one part only. Then the whole window takes a drop. It looks again at the start of each drag. */
export function useAlone(): boolean {
  const [alone, setAlone] = useState(true);
  useEffect(() => {
    const look = () => { flushSync(() => { setAlone(document.querySelectorAll(PART).length === 1); }); };
    window.addEventListener("dragenter", look, true);
    return () => { window.removeEventListener("dragenter", look, true); };
  }, []);
  return alone;
}
