import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import type { ReactNode } from "react";

import { clsx } from "clsx";

import { nothing } from "./slot.ts";

export interface AvatarProps {
  /** The name of the person or the model, such as "Ada Lovelace". It gives the initials and the colour. It shows on hover. */
  name: string;
  /**
   * A picture: a file of the page, or a `data:` address. The page blocks a picture from the web, so let the host read it.
   * Until the picture is there, and when it fails, the mark or the initials show.
   */
  src?: string | undefined;
  /** One icon or one character in place of the initials, such as `<Bot />` for a model. */
  mark?: ReactNode;
  /** A CSS colour for the mark. Without it, the name gives the colour. There are only 6, so two names can have the same one. */
  color?: string | undefined;
  /** 24, 32, or 48 points. The default is `md`. */
  size?: "sm" | "md" | "lg";
  /** The name stands in text beside the Avatar, so a screen reader must not hear it two times. */
  silent?: boolean;
  /** Layout classes, such as a margin. */
  className?: string;
}

/** Skin colours that look apart in both skins. */
const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-4)",
  "var(--chart-5)",
  "color-mix(in oklab, var(--chart-1), var(--chart-4))",
  "color-mix(in oklab, var(--chart-1), var(--chart-2))",
];
const SIZES = { sm: "size-(--brne-avatar-sm,--spacing(6)) *:text-[length:calc(5em/6)] [&_svg]:size-(--brne-icon-small,--spacing(3.5))", md: "size-(--brne-avatar-md,--spacing(8)) [&_svg]:size-(--brne-icon-normal,--spacing(4))", lg: "size-(--brne-avatar-lg,--spacing(12)) *:text-[length:calc(4em/3)] [&_svg]:size-(--brne-icon-huge,--spacing(6))" };

/** The same name gives the same colour in each window and on each day. */
function colorOf(name: string): string | undefined {
  let sum = 0;
  for (const character of name.trim().toLowerCase()) sum = (sum * 31 + (character.codePointAt(0) ?? 0)) % 1_000_003;
  return COLORS[sum % COLORS.length];
}

/** The first letter of the first word and of the last one. One emoji, or one letter with its marks, stays whole. */
function initialsOf(name: string): string {
  const words = name.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}.'’]*/gu) ?? [name.trim()];
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return [words[0], words.length > 1 ? words.at(-1) : ""].map((word) => [...letters.segment(word ?? "")][0]?.segment ?? "").join("").toLocaleUpperCase();
}

/**
 * A small square mark for a person or a model: a picture, an icon, or the initials.
 * @match-words avatar, profile picture, user icon, initials badge
 * @match-none no tag, role, or type marks a picture or initials mark; it is a styled span or image.
 * @program none: Rohan left it out of programs on 2026-12-20. A Message still draws one for its author.
 */
function Avatar({ name, src, mark, color = colorOf(name), size = "md", silent = false, className }: AvatarProps) {
  return (
    <AvatarRoot
      {...(silent ? { "aria-hidden": true } : { role: "img", title: name })}
      className={clsx("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-(--brne-avatar-corner,var(--dsw-radius-sm)) border align-middle brne-text-initials text-foreground select-none", SIZES[size], className)}
      style={{ backgroundColor: `color-mix(in srgb, ${color} 30%, var(--card))`, borderColor: `color-mix(in srgb, ${color} 70%, var(--foreground))` }}
      data-brne="avatar"
    >
      {src === undefined || src === "" ? null : <AvatarImage src={src} alt="" draggable={false} className="size-full object-cover" />}
      <AvatarFallback className="inline-flex leading-none">{nothing(mark) ? initialsOf(name) : mark}</AvatarFallback>
    </AvatarRoot>
  );
}

export { Avatar };
