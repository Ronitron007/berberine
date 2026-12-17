"use client";

import { Text, type TextProps } from "../ui/text.tsx";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

const TextContentSchema = z.object({
  text: z.string(),
  size: z.enum(["small", "default", "large", "small-heavy", "large-heavy"]).optional(),
});

const LOOKS: Record<string, Pick<TextProps, "size" | "heavy" | "muted">> = {
  small: { size: "sm", muted: true },
  default: { size: "base" },
  large: { size: "lg" },
  "small-heavy": { size: "sm", heavy: true },
  "large-heavy": { size: "lg", heavy: true },
};

export const TextContent = defineComponent({
  name: "TextContent",
  props: TextContentSchema,
  description:
    'Text block with optional size. size: "small" | "default" | "large" | "small-heavy" | "large-heavy".',
  component: ({ props }) => <Text {...(LOOKS[props.size ?? "default"] ?? LOOKS["default"])}>{props.text}</Text>,
});
