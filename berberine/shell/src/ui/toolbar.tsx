import { Toolbar as ToolbarRoot, ToolbarButton, ToolbarSeparator as ToolbarSeparatorRoot } from "@ui-sdk/react/toolbar";
import type { ReactNode } from "react";

import { clsx } from "clsx";

import { ToolbarItemContext } from "./button.tsx";

// berberine `kit_components.press_type`: one closed Toolbar on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`), a row of
// buttons with one tab stop. The arrow keys, Home, and End move between them. The props are ours (`ui_sdk.surface`).

export interface ToolbarProps {
  /** The accessible name, such as "Formatting". It does not show. */
  label: string;
  /**
   * The items: Button, Toggle, CopyButton, ConfirmButton, and a Button in a Tooltip. Text and a ToolbarSeparator can stand
   * between them. Put no field, Select, Popover, or Dialog in it: the arrow keys do not reach them. A Toggle is as high
   * as a Button of size `sm` or `icon-sm`. A press moves the focus to the item. For the toolbar of an editor, focus the
   * editor again in the callback of the item: the selection is still there.
   */
  children: ReactNode;
  /** Turns off each item. A person can still reach the items and read their names. */
  disabled?: boolean;
  /** Layout classes, such as a margin. The row wraps when it is too long. */
  className?: string;
}

/**
 * A row of small buttons that belong together, with one Tab stop.
 * @match-words toolbar, tool row, icon row, action bar
 * @match-rule role=toolbar
 * @program later: programs.frame
 */
function Toolbar({ label, children, disabled = false, className }: ToolbarProps) {
  return (
    <ToolbarRoot
      aria-label={label}
      disabled={disabled}
      className={clsx("flex min-w-0 flex-wrap items-center gap-1.5", className)}
      data-brne="toolbar"
    >
      <ToolbarItemContext value={ToolbarButton}>{children}</ToolbarItemContext>
    </ToolbarRoot>
  );
}

/** A thin line between two groups of items in a Toolbar. */
function ToolbarSeparator() {
  return <ToolbarSeparatorRoot className="mx-0.5 h-5 w-px shrink-0 bg-input" data-brne="toolbar-separator" />;
}

export { Toolbar, ToolbarSeparator };
