import { useSyncExternalStore } from "react";

function follow(changed: () => void): () => void {
  const skin = new MutationObserver(changed);
  skin.observe(document.documentElement, { attributeFilter: ["data-skin-shape"] });
  document.head.addEventListener("load", changed, true);
  return () => {
    skin.disconnect();
    document.head.removeEventListener("load", changed, true);
  };
}

/** A size of the skin that a part needs as a number, such as the gap of a popup. */
export function useSkinSize(name: `--brne-${string}`, own: number): number {
  return useSyncExternalStore(follow, () => {
    const size = Number.parseFloat(getComputedStyle(document.body).getPropertyValue(name));
    return Number.isNaN(size) ? own : size;
  }, () => own);
}
