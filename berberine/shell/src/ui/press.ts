import type { MouseEvent, SyntheticEvent } from "react";
import { CONTROL } from "../skin/controls.ts";

/** The press is on the box, and not on another control that lies in it, or on a popup of that control. */
export function pressedItself({ target, currentTarget, defaultPrevented }: MouseEvent<HTMLElement>, cover: Element | null): boolean {
  if (defaultPrevented || !(target instanceof Element) || !currentTarget.contains(target)) return false;
  const control = target.closest(CONTROL);
  return control === null || control === cover || !currentTarget.contains(control) || control === currentTarget;
}

const stop = (event: SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

/** What a control wears while it works. It keeps the focus, so that a person does not lose their place. */
export const whileBusy = { "aria-busy": true, "aria-disabled": true, "data-busy": "", onClickCapture: stop } as const;
