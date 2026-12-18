import { announce } from "@ui-sdk/core";
import { Button as ButtonRoot } from "@ui-sdk/react/button";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import { LoaderCircleIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { clsx } from "clsx";

import { Button } from "./button.tsx";
import { Textarea } from "./textarea.tsx";
import { Tooltip } from "./tooltip.tsx";

// berberine `kit_components.press_type`: one closed Composer, our Textarea with a send button on the Button of
// @ui-sdk/react 0.1.0-beta.20 (`ui_sdk.version`). The props are ours (`ui_sdk.surface`).

/** How a send ended. The `message` of a send that failed shows below the box. */
export type ComposerAnswer = { ok: true } | { ok: false; message: string };

export interface ComposerProps {
  /** The label of the box. It is also the accessible name. */
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /** The text in the box. Keep it in page state and set it at once: a later answer of the host loses letters. */
  value: string;
  /** Runs when a person changes the text, and with an empty text after a send that ended well. */
  onValueChange: (value: string) => void;
  /**
   * Sends the text, with no spaces or empty lines at its ends. It runs on the button, and on Command+Enter on a Mac or
   * Ctrl+Enter on other systems. Enter alone starts a new line. Return `{ ok: true }` only when the text arrived. After
   * `{ ok: false, message }` or an error, the text stays. Until the answer, nobody can change the text or send it again.
   * A refused call of a widget action does not throw: read its answer, and return `ok: false`. Keep the Composer mounted
   * until the answer. A Composer that goes away, such as in a closed Popover or with a new `key`, does not empty the text,
   * and its text can be sent again.
   */
  onSend: (text: string) => ComposerAnswer | Promise<ComposerAnswer>;
  /** The text of the button. The default is "Send". */
  sendLabel?: string;
  placeholder?: string;
  /** The lines that show when the text is short. The box grows with the text up to 12 lines, and then it scrolls. */
  rows?: number;
  /** What the text answers, such as a message. It shows above the box, in at most 3 lines. */
  quote?: ReactNode;
  /** Adds a button that removes the quote. Escape does the same. The parent then gives no `quote`. */
  onQuoteRemove?: () => void;
  /** A short text beside the button, such as "Posting as Ada". */
  note?: ReactNode;
  disabled?: boolean;
  /** Layout classes of the outer element, such as a width. */
  className?: string;
}

/** Sends the text one time, keeps it until the answer, and empties the box only after a send that ended well. */
function useSend({ value, onValueChange, onSend }: Pick<ComposerProps, "value" | "onValueChange" | "onSend">, onSent: () => void) {
  const running = useRef(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // A send can end after the parent drew the Composer again, or took it away. After that, the text can be a new draft in
  // another Composer, so this one does not empty it.
  const latest = useRef<{ value: string; onValueChange: (value: string) => void } | null>(null);
  useEffect(() => {
    latest.current = { value, onValueChange };
    return () => { latest.current = null; };
  });

  const send = async () => {
    if (running.current) return;
    running.current = true;
    setSending(true);
    setProblem(null);
    announce("Sending");
    let answer: ComposerAnswer;
    try {
      answer = await onSend(value.trim());
    } catch (error) {
      answer = { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    running.current = false;
    setSending(false);
    if (!answer.ok) {
      setProblem(answer.message === "" ? "The text was not sent." : answer.message);
      return;
    }
    announce("Sent");
    if (latest.current?.value === value) latest.current.onValueChange("");
    onSent();
  };
  return { send, sending, problem, clearProblem: () => { setProblem(null); } };
}

/**
 * A box to write and send a message, such as at the bottom of a chat. It holds plain text only: no files, and no formatting.
 * @match-words message composer, chat input, compose box, prompt box
 * @match-rule tag=form + hasChild=textarea + hasChild=button
 * @program later: programs.controls
 */
function Composer({ label, hideLabel = false, value, onValueChange, onSend, sendLabel = "Send", placeholder, rows = 2, quote, onQuoteRemove, note, disabled = false, className }: ComposerProps) {
  const root = useRef<HTMLDivElement>(null);
  const empty = value.trim() === "";
  const quoted = quote !== undefined && quote !== null && quote !== false;
  const hint = useShortcutHint("mod+enter");
  const focusBox = () => { root.current?.querySelector("textarea")?.focus(); };

  const { send, sending, problem, clearProblem } = useSend({ value, onValueChange, onSend }, () => {
    if (root.current?.contains(document.activeElement) === true) focusBox();
  });
  const submit = () => { if (!empty && !disabled) void send(); };
  const removeQuote = () => {
    onQuoteRemove?.();
    focusBox();
  };

  return (
    <div
      ref={root}
      className={clsx("flex min-w-0 flex-col gap-1.5", className)}
      onKeyDownCapture={(event) => {
        // A held shortcut sends one time.
        if (event.repeat && event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing || !quoted || onQuoteRemove === undefined || sending) return;
        // The Dialog or the Popover around the Composer stays open.
        event.preventDefault();
        event.stopPropagation();
        removeQuote();
      }}
      data-brne="composer"
    >
      {quoted ? (
        <div className="flex min-w-0 items-start gap-1 border-s-2 border-primary-border ps-2" data-brne="composer-quote">
          <div className="line-clamp-3 min-w-0 flex-1 text-[11px] leading-4 wrap-anywhere text-muted-foreground">{quote}</div>
          {onQuoteRemove === undefined ? null : (
            <Tooltip text="Remove the quote"><Button variant="ghost" size="icon-xs" onClick={removeQuote} disabled={disabled || sending}><XIcon aria-hidden="true" /></Button></Tooltip>
          )}
        </div>
      ) : null}
      <Textarea
        label={label}
        hideLabel={hideLabel}
        value={value}
        onValueChange={(next) => {
          clearProblem();
          onValueChange(next);
        }}
        onSubmit={submit}
        {...(placeholder === undefined ? {} : { placeholder })}
        rows={rows}
        readOnly={sending}
        disabled={disabled}
      />
      {problem === null ? null : <p role="alert" className="m-0 text-[11px] leading-4 wrap-anywhere text-destructive-text" data-brne="composer-problem">{problem}</p>}
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1 text-[11px] leading-4 wrap-anywhere text-muted-foreground">{note}</div>
        {/* The keys are in the button, because a tooltip covers the text that a person sends. */}
        <ButtonRoot
          disabled={disabled || empty || sending}
          focusableWhenDisabled={!disabled}
          aria-busy={sending}
          aria-keyshortcuts={hint.ariaKeyshortcuts}
          onClick={submit}
          render={<Button size="sm" />}
          data-brne="composer-send"
        >
          {sending ? <LoaderCircleIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
          {sendLabel}
          <kbd aria-hidden="true" className="font-sans text-[10px] font-normal">{hint.text}</kbd>
        </ButtonRoot>
      </div>
    </div>
  );
}

export { Composer };
