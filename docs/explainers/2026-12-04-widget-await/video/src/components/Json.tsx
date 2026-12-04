import React from "react";
import { COLOR, Concept, FONT, TYPE, tint } from "../style";

type Line = { indent: number; text: string; key?: string };

/** Pretty-print a JSON value into lines. Each line keeps the key it starts with, so a scene can light one field. */
const lines = (value: unknown, indent = 0, key?: string, last = true): Line[] => {
  const head = key === undefined ? "" : `"${key}": `;
  const comma = last ? "" : ",";
  if (value !== null && typeof value === "object") {
    const isArray = Array.isArray(value);
    const entries = isArray ? (value as unknown[]).map((v, i) => [String(i), v] as const) : Object.entries(value as object);
    const [open, close] = isArray ? ["[", "]"] : ["{", "}"];
    if (entries.length === 0) return [{ indent, text: `${head}${open}${close}${comma}`, key }];
    const flat = JSON.stringify(value);
    if (flat.length <= 44) return [{ indent, text: `${head}${flat.replace(/,"/g, ', "').replace(/":/g, '": ')}${comma}`, key }];
    return [
      { indent, text: `${head}${open}`, key },
      ...entries.flatMap(([k, v], i) => lines(v, indent + 1, isArray ? undefined : k, i === entries.length - 1)),
      { indent, text: `${close}${comma}` },
    ];
  }
  return [{ indent, text: `${head}${JSON.stringify(value)}${comma}`, key }];
};

/**
 * A white panel with real JSON. `lit` lights the lines whose key is in the list, in the color of `concept`.
 * `fontSize` stays at or above TYPE.code unless a scene must fit a long value.
 */
export const JsonPanel: React.FC<{
  value: unknown;
  label?: string;
  lit?: string[];
  concept?: Concept;
  fontSize?: number;
  style?: React.CSSProperties;
}> = ({ value, label, lit = [], concept = "log", fontSize = TYPE.code, style }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "18px 24px", ...style }}>
    {label && <div style={{ fontFamily: FONT.sans, fontSize: 26, color: COLOR.muted, marginBottom: 10 }}>{label}</div>}
    {lines(value).map((line, i) => {
      const on = line.key !== undefined && lit.includes(line.key);
      return (
        <div
          key={i}
          style={{
            fontFamily: FONT.mono,
            fontSize,
            lineHeight: 1.38,
            whiteSpace: "pre",
            paddingLeft: line.indent * fontSize * 1.2,
            background: on ? tint(COLOR[concept]) : "transparent",
            boxShadow: on ? `inset 3px 0 0 ${COLOR[concept]}` : "none",
          }}
        >
          {line.text}
        </div>
      );
    })}
  </div>
);
