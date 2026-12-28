import { announce } from "@ui-sdk/core";
import { Button as ButtonRoot } from "@ui-sdk/react/button";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { Tooltip } from "./tooltip.tsx";

export type ConfirmButtonProps = {
  /** What the button does, such as "Delete". */
  label: string;
  /** What the button says after the first press. The default is the label with a question mark, such as "Delete?". */
  confirmLabel?: string;
  /** Runs on the second press. The button asks again for each run. */
  onConfirm: () => void;
  /** What the button acts on, such as the text of its row. Only a screen reader reads it, as in "Delete: Buy milk". */
  subject?: string;
  /** `ghost` has no fill and no line, for a button in a row of a list. While it asks, each variant is red. */
  variant?: "outline" | "ghost";
  disabled?: boolean;
  /** Layout classes, such as a margin. */
  className?: string;
} & (
  | { hideLabel?: false; icon?: ReactNode }
  /**
   * Only the icon shows until the first press. The label is then the tooltip and the accessible name. The button grows
   * while it asks, so leave room beside it.
   */
  | { hideLabel: true; icon: ReactNode }
);

/** The button stops asking after this time, in ms. */
const ASKS_FOR = 5000;
/** A second press in this time after the first one is part of a double-click, so it does not confirm. */
const DOUBLE = 500;

/**
 * A button that asks one time before it acts, such as to delete.
 * @match-words confirmation button, confirm delete, are you sure, two step button
 * @match-none it is a plain button; the two step ask needs handler analysis.
 * @program Button
 */
function ConfirmButton({ label, confirmLabel = `${label}?`, subject, onConfirm, variant = "outline", hideLabel = false, icon, disabled = false, className }: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false);
  const askedAt = useRef(0);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => { setAsking(false); }, ASKS_FOR);
    return () => { clearTimeout(timer); };
  }, [asking]);
  if (disabled && asking) setAsking(false);
  const iconOnly = hideLabel && !asking;
  const button = (
    <ButtonRoot
      disabled={disabled}
      onClick={(event) => {
        if (!asking) {
          askedAt.current = event.timeStamp;
          setAsking(true);
          announce(`${confirmLabel} Press again to confirm.`);
        } else if (event.detail < 2 && event.timeStamp - askedAt.current > DOUBLE) {
          setAsking(false);
          onConfirm();
        }
      }}
      onKeyDown={(event) => {
        if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
        if (event.key !== "Escape" || !asking) return;
        event.preventDefault();
        event.stopPropagation();
        setAsking(false);
      }}
      onBlur={() => { setAsking(false); }}
      render={<Button variant={asking ? "destructive" : variant} size={iconOnly ? "icon-sm" : "sm"} className={className} />}
      {...(subject === undefined ? {} : { "aria-label": asking ? `${confirmLabel} ${subject}` : `${label}: ${subject}` })}
      data-brne="confirm-button"
    >
      {icon}
      {iconOnly ? null : (
        <span className="grid text-center *:col-start-1 *:row-start-1">
          {hideLabel ? null : <span className={clsx(asking && "invisible")}>{label}</span>}
          <span className={clsx(!asking && "invisible")}>{confirmLabel}</span>
        </span>
      )}
    </ButtonRoot>
  );
  return hideLabel ? <Tooltip text={asking ? confirmLabel : label}>{button}</Tooltip> : button;
}

export { ConfirmButton };
