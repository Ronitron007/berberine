import { Toggle as ToggleRoot, ToggleIcon } from "@ui-sdk/react/toggle";
import type { ReactNode } from "react";

import { clsx } from "clsx";

// berberine `kit_components.base`: one closed Toggle on @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`), a button that
// stays pressed. The props are ours (`ui_sdk.surface`).

export interface ToggleProps {
  /** What is on while the button is pressed. It stays the same in both states. */
  label: string;
  /** Keeps the label for a screen reader only. The toggle then needs an icon. */
  hideLabel?: boolean;
  icon?: ReactNode;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  disabled?: boolean;
  /** Layout classes, such as a margin. */
  className?: string;
}

function Toggle({ label, hideLabel = false, icon, pressed, onPressedChange, disabled = false, className }: ToggleProps) {
  return (
    <ToggleRoot
      {...(hideLabel ? { "aria-label": label } : {})}
      pressed={pressed}
      onPressedChange={(next) => { onPressedChange(next); }}
      disabled={disabled}
      className={clsx(
        "inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded border border-input bg-card text-xs font-semibold whitespace-nowrap brne-raised transition-all outline-none [&_svg]:size-3.5",
        hideLabel ? "w-7" : "px-2.5",
        "hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus",
        "data-pressed:border-primary-border data-pressed:bg-primary data-pressed:text-primary-foreground data-pressed:brne-pressed data-disabled:pointer-events-none data-disabled:opacity-45",
        className,
      )}
      data-brne="toggle"
    >
      {icon === undefined ? null : <ToggleIcon className="inline-flex">{icon}</ToggleIcon>}
      {hideLabel ? null : label}
    </ToggleRoot>
  );
}

export { Toggle };
