import { Tooltip as TooltipRoot, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { type ReactElement, useEffect, useRef } from "react";

// berberine `kit_components.base`: one closed Tooltip on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). It takes the
// place of the native `title`, which a keyboard can not open. The props are ours (`ui_sdk.surface`).

export interface TooltipProps {
  /** A few plain words. The text names a control with only an icon, and describes any other control. */
  text: string;
  /** The keys of the same action, such as "mod+enter". The tooltip only shows them. */
  shortcut?: string;
  /**
   * The one control that the tooltip belongs to: a Button, an Input, a Checkbox, a Switch, or a plain element. The other
   * parts of the kit do not take a tooltip. A button with `disabled` shows none, so use `aria-disabled` and ignore the press.
   */
  children: ReactElement;
}

function Tooltip({ text, shortcut, children }: TooltipProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (trigger.current === null) console.error(`Tooltip "${text}": its child does not pass on the props and the ref that it gets, so the tooltip can not open.`);
  }, [text]);
  return (
    <TooltipRoot {...(shortcut === undefined ? {} : { shortcut })}>
      <TooltipTrigger ref={trigger} render={children} />
      <TooltipContent
        sideOffset={6}
        collisionPadding={8}
        className="m-0 max-w-56 wrap-anywhere rounded-sm border border-input bg-popover px-2 py-1 text-[11px] leading-4 text-popover-foreground brne-raised transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none"
        data-brne="tooltip"
      >
        {text}
        {shortcut === undefined ? null : <TooltipShortcut className="ms-1.5 text-muted-foreground" />}
      </TooltipContent>
    </TooltipRoot>
  );
}

export { Tooltip };
