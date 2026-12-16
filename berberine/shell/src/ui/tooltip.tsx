import { Tooltip as TooltipRoot, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-sdk/react/tooltip";
import type { ReactElement } from "react";

// berberine `kit_components.base`: one closed Tooltip on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). It takes the
// place of the native `title`, which a keyboard can not open. The props are ours (`ui_sdk.surface`).

export interface TooltipProps {
  /** A few plain words. The text names a control with only an icon, and describes any other control. */
  text: string;
  /** The keys of the same action, such as "mod+enter". The tooltip only shows them. */
  shortcut?: string;
  side?: "top" | "right" | "bottom" | "left";
  /** The one control that the tooltip belongs to, such as a Button. */
  children: ReactElement;
}

function Tooltip({ text, shortcut, side = "top", children }: TooltipProps) {
  return (
    <TooltipRoot {...(shortcut === undefined ? {} : { shortcut })}>
      <TooltipTrigger render={children} />
      <TooltipContent
        side={side}
        sideOffset={6}
        collisionPadding={8}
        className="m-0 max-w-56 rounded-sm border border-input bg-popover px-2 py-1 text-[11px] leading-4 text-popover-foreground brne-raised transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none"
        data-brne="tooltip"
      >
        {text}
        {shortcut === undefined ? null : <TooltipShortcut className="ms-1.5 text-muted-foreground" />}
      </TooltipContent>
    </TooltipRoot>
  );
}

export { Tooltip };
