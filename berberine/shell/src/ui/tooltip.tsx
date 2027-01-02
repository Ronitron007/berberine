import { Tooltip as TooltipRoot, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { type ReactElement, useEffect, useRef, useState } from "react";
import { FRAMED } from "../skin/controls.ts";
import { useSkinSize } from "./skin-size.ts";

export interface TooltipProps {
  /** A few plain words. The text names a control with only an icon, and describes any other control. */
  text: string;
  /** The keys of the same action, such as "mod+enter". The tooltip only shows them. */
  shortcut?: string;
  /**
   * One Button or one link. Another child shows no tooltip. For a field, put a small help Button beside it. A Button with
   * `disabled` shows none: use `aria-disabled` with the class `opacity-(--brne-fade,45%)`, and ignore the press.
   */
  children: ReactElement;
  /** Shows no tooltip for now, such as for a name that is not cut off. */
  disabled?: boolean;
}

/** What can be a trigger. UI SDK sets `type="button"` on it, and its text can take the place of the name of a field. */
const TRIGGER = "button:not([role]), [role=button], [role=tab], a[href]";

/**
 * A few words on a control on hover and on focus, such as the name of an icon button.
 * @match-words tooltip, hover hint, label on hover, hint text
 * @match-none no tag, role, or type marks a tooltip; it is a hover handler and a positioned div.
 * @program none: It holds one button. `iconOnly` of a button entry shows the label as a tooltip.
 */
function Tooltip({ text, shortcut, children, disabled = false }: TooltipProps) {
  const gap = useSkinSize("--brne-tip-gap", 6);
  const gapOfText = useSkinSize("--brne-tip-bare", gap);
  const trigger = useRef<HTMLButtonElement>(null);
  const [refused, setRefused] = useState(false);
  const [framed, setFramed] = useState(true);
  useEffect(() => { if (trigger.current !== null) setFramed(trigger.current.matches(FRAMED)); }, [children]);
  useEffect(() => {
    if (refused || trigger.current?.matches(TRIGGER)) return;
    console.error(`Tooltip "${text}": its child must be one Button or one link, so it shows no tooltip.`);
    if (trigger.current !== null) setRefused(true);
  }, [text, refused]);
  if (refused) return children;
  return (
    <TooltipRoot disabled={disabled} {...(shortcut === undefined ? {} : { shortcut })}>
      <TooltipTrigger ref={trigger} render={children} />
      <TooltipContent
        sideOffset={framed ? gap : gapOfText}
        collisionPadding={8}
        className="m-0 max-w-(--brne-tip-width,--spacing(56)) wrap-anywhere rounded-sm px-(--brne-tip-side,--spacing(2)) pt-(--brne-tip-ends,--spacing(1)) pb-(--brne-tip-bottom,var(--brne-tip-ends,--spacing(1))) brne-text-caption brne-own-tip brne-overlay brne-tip brne-enter"
        data-brne="tooltip"
      >
        {text}
        {shortcut === undefined ? null : <TooltipShortcut className="ms-1.5 text-muted-foreground" />}
      </TooltipContent>
    </TooltipRoot>
  );
}

export { Tooltip };
