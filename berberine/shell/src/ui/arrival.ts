import { createContext, createElement, use, useLayoutEffect, useState, type ReactNode } from "react";

const SETTLED_AFTER = 600;
const OVER_AFTER = 1000;
const Opened = createContext(performance.now());

export function Opening({ children }: { children?: ReactNode }): ReactNode {
  const [since] = useState(() => performance.now());
  return createElement(Opened, { value: since }, children);
}

export function useArrival(): string {
  const since = use(Opened);
  const [arrives, setArrives] = useState(false);
  useLayoutEffect(() => {
    if (document.visibilityState === "hidden" || performance.now() - since < SETTLED_AFTER) return undefined;
    setArrives(true);
    const over = setTimeout(() => { setArrives(false); }, OVER_AFTER);
    return () => { clearTimeout(over); };
  }, [since]);
  return arrives ? "brne-arrive" : "";
}
