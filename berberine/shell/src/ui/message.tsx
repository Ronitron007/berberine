import { type ReactNode, useId } from "react";

import { clsx } from "clsx";

import { Avatar, type AvatarProps } from "./avatar.tsx";
import { nothing } from "./slot.ts";
import { TimeText, type TimeTextProps } from "./time-text.tsx";

// berberine `kit_components.facts_records`: one post of a person or a model. It is plain markup around our Avatar and our
// TimeText: UI SDK has no control for it.

export interface MessageProps {
  /** The name of the author. It gives the initials and the colour of the Avatar. */
  author: string;
  /** The Avatar of the author, when the initials are not enough. */
  avatar?: Pick<AvatarProps, "src" | "mark" | "color">;
  /** When the author wrote it, as the `value` of a TimeText. */
  time?: TimeTextProps["value"];
  /** The text. Its line breaks show. Put a long one in a ClampedText. It shows plain text: Markdown marks stay as they are. */
  children?: ReactNode;
  /** The message that this one answers. It shows above the text, in at most 2 lines. */
  quote?: { author?: string; text: string };
  /** Small Buttons below the text, such as Reply and a CopyButton. */
  actions?: ReactNode;
  /** Layout classes, such as a padding. Messages have no line between them: put each one in an `<li>` of a List for it. */
  className?: string;
}

/**
 * One post in a chat or a thread, of a person or a model.
 * @match-words message, chat message, post, thread entry
 * @match-none no tag, role, or type marks a chat message; it is a styled div.
 * @program later: programs.facts
 */
function Message({ author, avatar, time, children, quote, actions, className }: MessageProps) {
  const name = useId();
  return (
    <article aria-labelledby={name} className={clsx("flex min-w-0 gap-2", className)} data-brne="message">
      <Avatar name={author} {...avatar} size="sm" silent />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-h-6 min-w-0 items-center gap-2">
          <span id={name} className="truncate text-xs font-semibold" title={author}>{author}</span>
          {time === undefined ? null : <TimeText value={time} className="shrink-0 text-[11px] text-muted-foreground" />}
        </div>
        {quote === undefined ? null : (
          <blockquote className="line-clamp-2 border-s-2 border-input ps-2 text-xs text-muted-foreground wrap-anywhere" data-brne="message-quote">
            {quote.author === undefined ? null : <span className="font-semibold">{quote.author}: </span>}
            {quote.text}
          </blockquote>
        )}
        {nothing(children) ? null : <div className="text-sm whitespace-pre-line wrap-anywhere" data-brne="message-text">{children}</div>}
        {nothing(actions) ? null : <div className="flex flex-wrap items-center gap-1.5 pt-0.5" data-brne="message-actions">{actions}</div>}
      </div>
    </article>
  );
}

export { Message };
