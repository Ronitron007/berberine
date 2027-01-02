import { useSyncExternalStore } from "react";

function follow(changed: () => void): () => void {
  const skin = new MutationObserver(changed);
  skin.observe(document.documentElement, { attributeFilter: ["data-skin-shape", "data-skin-motion", "data-skin-arrangement"] });
  document.head.addEventListener("load", changed, true);
  return () => {
    skin.disconnect();
    document.head.removeEventListener("load", changed, true);
  };
}

type Name = `--brne-${string}`;

/** A value of the skin as text. It is empty when the skin does not set it. */
export function useSkinValue(name: Name): string {
  return useSyncExternalStore(follow, () => getComputedStyle(document.body).getPropertyValue(name).trim(), () => "");
}

/** A size of the skin that a part needs as a number, such as the gap of a popup. */
export function useSkinSize(name: Name, own: number): number {
  const size = Number.parseFloat(useSkinValue(name));
  return Number.isNaN(size) ? own : size;
}

const EDGES = ["start", "center", "end"] as const;

/** Where a popup opens: how far from its button, and which edge lines up with it. Give it to the content part of UI SDK. */
export function usePopupPlace() {
  const sideOffset = useSkinSize("--brne-popup-gap", 4);
  const given = useSkinValue("--brne-popups-edge");
  const align = EDGES.find((edge) => edge === given);
  return { sideOffset, collisionPadding: 8, ...(align === undefined ? {} : { align }) };
}
