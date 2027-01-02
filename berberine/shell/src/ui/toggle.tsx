import { Toggle as ToggleRoot, ToggleIcon } from "@ui-sdk/react/toggle";
import type { ReactNode } from "react";

import { clsx } from "clsx";

import { whileBusy } from "./press.ts";
import { Tooltip } from "./tooltip.tsx";

export type ToggleProps = {
  /** What is on while the button is pressed. It stays the same in both states. */
  label: string;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  disabled?: boolean;
  /** It works on the last press. A turning mark takes the place of its content, it keeps its size and the focus, and a press does nothing. */
  busy?: boolean;
  /** Layout classes, such as a margin. */
  className?: string;
} & (
  | { hideLabel?: false; icon?: ReactNode }
  /** Only the icon shows. The label is then the tooltip and the accessible name. */
  | { hideLabel: true; icon: ReactNode }
);

/**
 * A button that stays pressed, such as for a pin or bold text.
 * @match-words toggle button, pin button, bold button, pressed state, on off button
 * @match-rule tag=button + attr=aria-pressed + notInside=role:group,role:tablist
 * @match-rule tag=button + attr=data-active + notInside=role:group,role:tablist
 * @program later: programs.controls
 */
function Toggle({ label, hideLabel = false, icon, pressed, onPressedChange, disabled = false, busy = false, className }: ToggleProps) {
  const toggle = (
    <ToggleRoot
      pressed={pressed}
      onPressedChange={(next) => { onPressedChange(next); }}
      disabled={disabled}
      className={clsx(
        "inline-flex h-(--brne-button-sm-height,--spacing(7)) shrink-0 items-center justify-center gap-(--brne-button-sm-gap,--spacing(1)) rounded-sm brne-text-control-small whitespace-nowrap brne-raised transition-all [&_svg]:size-(--brne-button-sm-icon,--spacing(3.5))",
        hideLabel ? "w-(--brne-button-sm-height,--spacing(7))" : "px-(--brne-button-sm-side,--spacing(2.5))",
        "focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus",
        "data-disabled:pointer-events-none data-disabled:opacity-(--brne-fade,45%)",
        busy && "brne-busy",
        className,
      )}
      {...(busy ? whileBusy : {})}
      data-brne="toggle"
    >
      {icon === undefined ? null : <ToggleIcon className="inline-flex">{icon}</ToggleIcon>}
      {hideLabel ? null : label}
    </ToggleRoot>
  );
  return hideLabel ? <Tooltip text={label}>{toggle}</Tooltip> : toggle;
}

export { Toggle };
