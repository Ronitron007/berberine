import type { MouseEvent, SyntheticEvent } from "react";
import { CONTROL } from "../skin/controls.ts";

/** The two ends of the text that is selected now, or nothing. */
export function selectedNow(): readonly unknown[] {
  const selection = getSelection();
  return selection === null || selection.isCollapsed ? [] : [selection.anchorNode, selection.anchorOffset, selection.focusNode, selection.focusOffset];
}

/** The press is on the box. It is not on a control that lies in it or on a popup of that control, and it did not select text since `selected`. */
export function pressedItself({ target, currentTarget, defaultPrevented, detail }: MouseEvent<HTMLElement>, cover: Element | null, selected: readonly unknown[]): boolean {
  if (defaultPrevented || !(target instanceof Element) || !currentTarget.contains(target)) return false;
  const byPointer = detail > 0;
  if (byPointer && selectedNow().some((end, at) => end !== selected[at])) return false;
  const control = target.closest(CONTROL);
  return control === null || control === cover || !currentTarget.contains(control) || control === currentTarget;
}

const stop = (event: SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

/** What a control wears while it works. It keeps the focus, so that a person does not lose their place. */
export const whileBusy = { "aria-busy": true, "aria-disabled": true, "data-busy": "", onClickCapture: stop } as const;
