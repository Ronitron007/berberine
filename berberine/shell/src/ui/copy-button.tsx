import { announce } from "@ui-sdk/core";
import { Button as ButtonRoot } from "@ui-sdk/react/button";
import { CheckIcon, CopyIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.press_type`: one closed CopyButton on the Button of @ui-sdk/react 0.1.0-beta.20
// (`ui_sdk.version`). The props are ours (`ui_sdk.surface`).

export interface CopyButtonProps {
  /** What goes to the clipboard, as plain text. A function runs at each press, so a long text is made only then. */
  text: string | (() => string);
  /** The text of the button. The default is "Copy". Name the thing when there is more than one, such as "Copy link". */
  label?: string;
  /** Shows only the icon. The label is then the tooltip and the accessible name. */
  hideLabel?: boolean;
  /** `ghost` has no fill and no line, for a button beside a text or in a row of a list. */
  variant?: "outline" | "ghost";
  disabled?: boolean;
  /** Layout classes, such as a margin. */
  className?: string;
}

/** How long "Copied" and "Copy failed" show, in ms. */
const SHOWN = { copied: 2000, failed: 5000 };

/**
 * A button that copies a text, and shows that it did.
 * @match-words copy button, copy to clipboard, copy text, copied feedback
 * @match-none it is a plain button; the copy action needs handler analysis.
 * @program later: programs.controls
 */
function CopyButton({ text, label = "Copy", hideLabel = false, variant = "outline", disabled = false, className }: CopyButtonProps) {
  const [result, setResult] = useState<{ is: keyof typeof SHOWN } | null>(null);
  useEffect(() => {
    if (result === null) return;
    const timer = setTimeout(() => { setResult(null); }, SHOWN[result.is]);
    return () => { clearTimeout(timer); };
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof text === "string" ? text : text());
      setResult({ is: "copied" });
      announce("Copied");
    } catch (error) {
      console.error(`CopyButton "${label}":`, error);
      setResult({ is: "failed" });
      announce("Copy failed", { priority: "assertive" });
    }
  };
  const copied = result?.is === "copied";
  const failed = result?.is === "failed";
  const button = (
    <ButtonRoot
      disabled={disabled}
      onClick={copy}
      render={<Button variant={variant} size={hideLabel && !failed ? "icon-sm" : "sm"} className={clsx(failed && "text-destructive-text", className)} />}
      data-brne="copy-button"
    >
      {copied ? <CheckIcon aria-hidden="true" /> : failed ? <TriangleAlertIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
      {failed ? "Copy failed" : hideLabel ? null : (
        // Both texts hold the width, so the button does not jump.
        <span className="grid text-center *:col-start-1 *:row-start-1">
          <span className={clsx(copied && "invisible")}>{label}</span>
          <span className={clsx(!copied && "invisible")}>Copied</span>
        </span>
      )}
    </ButtonRoot>
  );
  return hideLabel ? <Tooltip text={label}>{button}</Tooltip> : button;
}

export { CopyButton };
