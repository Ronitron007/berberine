import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

// berberine `kit_components.content`: a box for a drawing, with tools over its corners. It is plain markup on
// `ResizeObserver`: UI SDK has no control for it.

export interface StageSize {
  /** In points, the unit of CSS, of an svg, and of the pointer. */
  width: number;
  height: number;
  /** The pixels of the screen for one point, such as 2. A canvas of your own needs `width * ratio` pixels. */
  ratio: number;
}

export type StageProps = {
  /** What the drawing shows, such as "The solar system". A screen reader reads it. It does not show. */
  label: string;
  /**
   * The tools and the hints, one slot for each corner, such as a Toolbar or a Text. They lie over the drawing. The pointer
   * reaches a Button there, and it goes through a hint and through the space between the slots. A text over a busy drawing
   * needs a fill, such as the fill of a Badge.
   */
  topLeft?: ReactNode;
  topRight?: ReactNode;
  bottomLeft?: ReactNode;
  bottomRight?: ReactNode;
  /**
   * Layout classes. It fills the height of its parent, so put it in a Page with `flush`, or give it a height, such as `h-60`.
   * In a parent with no height it is 9/16 as high as it is wide.
   */
  className?: string;
} & (
  | {
    /**
     * Draws in 2D on a canvas that the Stage makes. One unit is one point, and the drawing is sharp on each screen. It
     * starts on an empty canvas in the text colour, and it runs again for each new function, size, and skin. A canvas does
     * not know `var(--primary)`: use `getComputedStyle(context.canvas).getPropertyValue("--primary")`. For an animation,
     * keep the same function with `useCallback`, clear the canvas at each step, and give back a function that stops it.
     */
    draw: (context: CanvasRenderingContext2D, size: StageSize) => void | (() => void);
    children?: never;
  }
  | {
    /**
     * One svg, or one canvas of your own, such as for WebGL. It fills the Stage, so give it no CSS size. A function gets
     * the size, also each new one, and never a size of 0: `(size) => <Scene {...size} />`. Use hooks in `Scene`, and not in
     * the function. For three.js, call `setPixelRatio(ratio)` and `setSize(width, height, false)` for each size.
     */
    children: ReactNode | ((size: StageSize) => ReactNode);
    draw?: never;
  }
);

interface Measured extends StageSize {
  /** The whole pixels of the screen. `width * ratio` can miss one of them. */
  pixels: { width: number; height: number };
}

/** The pixels that the screen gives to a length. The tools of a browser that act as another screen give wrong ones. */
function wholePixels(points: number, pixels: number): number {
  const exact = points * devicePixelRatio;
  return Math.abs(pixels - exact) <= 1 ? pixels : Math.max(1, Math.round(exact));
}

/** Null before the first measure. A Stage that nobody sees, such as in a closed panel, keeps its last size. */
function useSize(box: RefObject<HTMLElement | null>): Measured | null {
  const [size, setSize] = useState<Measured | null>(null);
  useLayoutEffect(() => {
    if (box.current === null) return;
    const observer = new ResizeObserver(([entry]) => {
      const pixels = entry?.devicePixelContentBoxSize[0];
      if (entry === undefined || pixels === undefined || pixels.inlineSize === 0 || pixels.blockSize === 0) return;
      const { width, height } = entry.contentRect;
      setSize({ width, height, ratio: devicePixelRatio, pixels: { width: wholePixels(width, pixels.inlineSize), height: wholePixels(height, pixels.blockSize) } });
    });
    // This box also changes with the ratio, such as on another display.
    observer.observe(box.current, { box: "device-pixel-content-box" });
    return () => { observer.disconnect(); };
  }, [box]);
  return size;
}

const DARK = "(prefers-color-scheme: dark)";
const onSkin = (changed: () => void) => {
  const dark = matchMedia(DARK);
  dark.addEventListener("change", changed);
  return () => { dark.removeEventListener("change", changed); };
};

function Canvas({ label, size, draw }: { label: string; size: Measured; draw: (context: CanvasRenderingContext2D, size: StageSize) => void | (() => void) }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dark = useSyncExternalStore(onSkin, () => matchMedia(DARK).matches);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (canvas.current === null || context === null || context === undefined) return;
    const { pixels, ...points } = size;
    // This also empties the canvas and takes back each setting of the last drawing.
    canvas.current.width = pixels.width;
    canvas.current.height = pixels.height;
    context.scale(pixels.width / points.width, pixels.height / points.height);
    // Chrome reads `currentColor` from the style attribute only, and it is black without one.
    canvas.current.style.color = "";
    canvas.current.style.color = context.fillStyle = context.strokeStyle = getComputedStyle(canvas.current).color;
    return draw(context, points) ?? undefined;
  }, [size, draw, dark]);
  return <canvas ref={canvas} role="img" aria-label={label} />;
}

/** A slot lets the pointer through. A part with a control in it does not, and the popup of a control does not. */
const SLOT = "flex min-w-0 flex-wrap gap-1.5 wrap-anywhere [&>*]:min-w-0 [&>:is(a,button,input,select,textarea,:has(a,button,input,select,textarea))]:pointer-events-auto [&_:is([popover],dialog)]:pointer-events-auto";
const ROW = "pointer-events-none absolute inset-x-0 z-1 flex gap-2 p-2 text-xs text-muted-foreground";

function Row({ start, end, className }: { start: ReactNode; end: ReactNode; className: string }) {
  if (nothing(start) && nothing(end)) return null;
  return (
    <div className={clsx(ROW, className)}>
      {nothing(start) ? null : <div className={SLOT}>{start}</div>}
      {nothing(end) ? null : <div className={clsx(SLOT, "ms-auto justify-end text-end")}>{end}</div>}
    </div>
  );
}

/**
 * A box for a canvas or an svg, with room for tools and hints in its corners.
 * @match-words stage, drawing area, canvas surface, code drawn surface
 * @match-none no tag, role, or type marks a drawing surface; it is a canvas or div with code.
 * @program none: It holds a drawing that code makes. A program has no drawing and no function to give.
 */
function Stage({ label, draw, children, topLeft, topRight, bottomLeft, bottomRight, className }: StageProps) {
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  return (
    <div className={clsx("relative isolate min-h-0 min-w-0 [:where(&)]:aspect-video [:where(&)]:size-full", className)} data-brne="stage">
      {/* The drawing is out of the flow, so it can not change the size that it gets. */}
      <div
        ref={box}
        {...(draw === undefined ? { role: "group", "aria-label": label } : {})}
        className="absolute inset-0 overflow-clip [&>:is(canvas,svg)]:block [&>:is(canvas,svg)]:size-full"
        data-brne="stage-drawing"
      >
        {size === null ? null : draw !== undefined ? <Canvas label={label} size={size} draw={draw} /> : typeof children === "function" ? children({ width: size.width, height: size.height, ratio: size.ratio }) : children}
      </div>
      <Row start={topLeft} end={topRight} className="top-0 items-start" />
      <Row start={bottomLeft} end={bottomRight} className="bottom-0 items-end" />
    </div>
  );
}

export { Stage };
