import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { clsx } from "clsx";

import { type ScrollEnds, scrollEnds } from "./scroll-ends.ts";
import { nothing } from "./slot.ts";

export interface PageProps {
  /** What stays at the top, such as ClosableTabs, a Toolbar, or a title. The header of the window shows the name of the widget, so do not repeat it. */
  top?: ReactNode;
  /** The middle. Only this part scrolls. A child with the class `h-full` fills it. */
  children?: ReactNode;
  /** What stays at the bottom, such as a Composer or a StatusLine. */
  bottom?: ReactNode;
  /**
   * Takes away the space around the middle, for an editor, a canvas, or a SplitView that fills it. A control needs 5 points
   * to the edge for its focus mark, so give it a margin then.
   */
  flush?: boolean;
  /** Classes of the outer element, such as a background. The Page always fills the window, so use one Page, and put it in no Card. */
  className?: string;
}

const UNDER = "[--brne-under-top:calc(var(--brne-page-top,0px)*var(--brne-bar-under,0))] [--brne-under-bottom:calc(var(--brne-page-bottom,0px)*var(--brne-bar-under,0))]";
const EDGE = "z-(--brne-bar-over,auto) flex min-h-0 min-w-0 flex-col gap-2 overflow-auto brne-bar px-(--brne-bar-side,--spacing(3)) py-(--brne-bar-ends,--spacing(2)) focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus";
const MIDDLE = "z-[calc(var(--brne-bar-under)-1)] -mt-(--brne-under-top) -mb-(--brne-under-bottom) min-h-[calc(--spacing(16)+var(--brne-under-top)+var(--brne-under-bottom))] min-w-0 flex-1 basis-0 scroll-pt-[calc(var(--brne-under-top)+var(--brne-bar-under,0)*6px)] scroll-pb-[calc(var(--brne-under-bottom)+var(--brne-bar-under,0)*6px)] overflow-auto focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus";
const FLUSH = "pt-(--brne-under-top) pb-(--brne-under-bottom)";
const ROOM = "px-[max(var(--brne-page-side,--spacing(3)),calc((100%-var(--brne-page-width,100%))/2))] pt-[calc(var(--brne-under-top)+var(--brne-page-side,--spacing(3)))] pb-[calc(var(--brne-under-bottom)+var(--brne-page-side,--spacing(3)))]";

function useBars(hasTop: boolean, hasBottom: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLElement>(null);
  const middle = useRef<HTMLElement>(null);
  const bottom = useRef<HTMLElement>(null);
  const [ends, setEnds] = useState<ScrollEnds>("none");
  useLayoutEffect(() => {
    const page = root.current;
    const main = middle.current;
    if (page === null || main === null) return;
    const look = () => { setEnds(scrollEnds(main)); };
    const measure = () => {
      page.style.setProperty("--brne-page-top", `${String(top.current?.offsetHeight ?? 0)}px`);
      page.style.setProperty("--brne-page-bottom", `${String(bottom.current?.offsetHeight ?? 0)}px`);
      look();
    };
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      for (const element of [top.current, main, bottom.current, ...main.children]) if (element !== null) sizes.observe(element);
    };
    let frame = 0;
    const content = new MutationObserver((changes) => {
      if (changes.some(({ target }) => target === main)) watch();
      if (frame === 0) frame = requestAnimationFrame(() => { frame = 0; look(); });
    });
    measure();
    watch();
    content.observe(main, { childList: true, characterData: true, subtree: true });
    main.addEventListener("scroll", look, { passive: true });
    return () => {
      sizes.disconnect();
      content.disconnect();
      cancelAnimationFrame(frame);
      main.removeEventListener("scroll", look);
    };
  }, [hasTop, hasBottom]);
  return { root, top, middle, bottom, above: ends === "top" || ends === "both", below: ends === "bottom" || ends === "both" };
}

/**
 * Fills the window: a top and a bottom that stay, and a middle that scrolls.
 * @match-words page frame, app layout, header and footer, scroll area
 * @match-none no tag, role, or type marks a page frame; it is a styled div layout.
 * @program later: programs.frame
 */
function Page({ top, children, bottom, flush = false, className }: PageProps) {
  const bars = useBars(!nothing(top), !nothing(bottom));
  return (
    <div ref={bars.root} className={clsx(UNDER, "fixed inset-0 flex min-w-0 flex-col bg-card text-foreground", className)} data-brne="page">
      {nothing(top) ? null : <header ref={bars.top} className={clsx(EDGE, "[--brne-faces-end:1]")} data-scrolled={bars.above ? "" : undefined} data-brne="page-top">{top}</header>}
      <main ref={bars.middle} className={clsx(MIDDLE, flush ? FLUSH : ROOM)} data-brne="page-middle">
        {children}
      </main>
      {nothing(bottom) ? null : <footer ref={bars.bottom} className={clsx(EDGE, "[--brne-faces-start:1]")} data-scrolled={bars.below ? "" : undefined} data-brne="page-bottom">{bottom}</footer>}
    </div>
  );
}

export { Page };
