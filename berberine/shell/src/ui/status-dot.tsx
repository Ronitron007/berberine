import { clsx } from "clsx";

export interface StatusDotProps {
  /** The state in a word or two, such as "Running". A screen reader hears it, also when it does not show. */
  label: string;
  /**
   * Shows the word after the dot. Show it unless the same word stands near the dot, or a legend explains the colours: many
   * people can not tell the colours apart. A dot with no word shows it only on hover.
   */
  showLabel?: boolean;
  /** The colour. `default` is an empty ring, for a thing that is off or waits. */
  tone?: "default" | "info" | "success" | "warning" | "destructive";
  /** The thing runs now. With the setting "Reduce motion", a still ring around the dot takes the place of the pulse. */
  pulse?: boolean;
  /** Layout classes, such as a margin. */
  className?: string;
}

const TONES = {
  default: "border-muted-foreground",
  info: "border-info bg-info",
  success: "border-success bg-success",
  warning: "border-warning-dot-line bg-warning-dot",
  destructive: "border-destructive-text bg-destructive-text",
};

/**
 * A small dot that tells a state with its colour, beside a label. A change of the state is silent. Use a StatusLine for a change that a screen reader must hear.
 * @match-words status dot, health dot, online dot, state light
 * @match-none no tag, role, or type marks a status dot; it is a styled span.
 * @program StatusDot
 */
function StatusDot({ label, showLabel = false, tone = "default", pulse = false, className }: StatusDotProps) {
  return (
    <span className={clsx("relative inline-flex min-w-0 max-w-full gap-(--brne-dot-gap,--spacing(1.5)) align-middle brne-text-caption", className)} data-brne="status-dot">
      <span aria-hidden="true" title={showLabel ? undefined : label} className="flex h-4 shrink-0 items-center">
        <span className="relative flex size-(--brne-dot-size,--spacing(2))">
          {pulse ? <span className={clsx("absolute inset-0 animate-ping rounded-full border motion-reduce:-inset-[3px] motion-reduce:animate-none motion-reduce:bg-transparent", TONES[tone])} data-brne="status-dot-pulse" /> : null}
          <span className={clsx("relative size-full rounded-full border", TONES[tone])} data-brne="status-dot-mark" />
        </span>
      </span>
      <span className={showLabel ? "min-w-0 wrap-anywhere" : "sr-only"}>{label}</span>
    </span>
  );
}

export { StatusDot };
