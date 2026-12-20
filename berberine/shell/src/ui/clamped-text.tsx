import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";

import { clsx } from "clsx";

// berberine `kit_components.facts_records`: the first lines of a text. It is plain markup on `line-clamp`: UI SDK has no
// control for it. The whole text stays in the page, so a screen reader reads it, and a search finds it.

export interface ClampedTextProps {
  /** The whole text. Its line breaks show. A new text stays open when the old one was open, so give each item its own `key`. */
  text: string;
  /** How many lines show before a person opens it. The default is 3. */
  lines?: number;
  /** The button that shows the rest. It is there only when the text is cut. The default is "Show more". */
  moreLabel?: string;
  /** The button that cuts the text again. The default is "Show less". */
  lessLabel?: string;
  /** Layout classes, such as a width. */
  className?: string;
}

/**
 * The first lines of a long text, with a button that shows the rest.
 * @match-words clamped text, read more, show more, truncated text
 * @match-none no tag, role, or type marks clamped text; it needs CSS and handler analysis.
 * @program none: Rohan left it out of programs on 2026-12-20. Text shows a long text whole.
 */
function ClampedText({ text, lines = 3, moreLabel = "Show more", lessLabel = "Show less", className }: ClampedTextProps) {
  const body = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const shown = open ? "none" : String(lines);

  useLayoutEffect(() => {
    const element = body.current;
    if (element === null) return;
    const measure = () => {
      // An open text is measured as a closed one, so the button goes away when the text fits in a wider window.
      element.style.setProperty("--lines", String(lines));
      // With a tight `leading-none`, the letters are a point higher than their line. A cut text has a whole line more.
      setCut(element.scrollHeight - element.clientHeight > Number.parseFloat(getComputedStyle(element).lineHeight) / 2);
      element.style.setProperty("--lines", shown);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // A font that loads late changes the lines, and a cut text keeps its height, so the observer does not see it.
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [text, lines, shown]);

  return (
    <div className={clsx("flex min-w-0 flex-col items-start gap-1.5 text-sm", className)} data-brne="clamped-text">
      <p ref={body} className="line-clamp-(--lines) w-full whitespace-pre-line wrap-anywhere" style={{ "--lines": shown } as CSSProperties}>{text}</p>
      {cut ? (
        <button
          type="button"
          onClick={() => { setOpen(!open); }}
          className="rounded-xs text-xs font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus"
        >
          {open ? lessLabel : moreLabel}
        </button>
      ) : null}
    </div>
  );
}

export { ClampedText };
