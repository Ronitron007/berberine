import React from "react";
import { COLOR, Concept, FONT, TYPE, tint } from "../style";

/**
 * Real code lines in a white panel. `excerpt` comes from data.json `code.<name>` (file, commit, line, lines).
 * `lit` holds line indexes (0-based) to light in the color of `concept`. `shown` reveals the first n lines only.
 */
export const CodePanel: React.FC<{
  excerpt: { file: string; commit: string; line: number; lines: string[] };
  lit?: number[];
  concept?: Concept;
  shown?: number;
  fontSize?: number;
  label?: string;
  style?: React.CSSProperties;
}> = ({ excerpt, lit = [], concept = "host", shown, fontSize = TYPE.code, label, style }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "16px 22px", ...style }}>
    <div style={{ fontFamily: FONT.sans, fontSize: 24, color: COLOR.muted, marginBottom: 10 }}>
      {label ?? `${excerpt.file}${excerpt.commit ? ` @ ${excerpt.commit}` : ""} · line ${excerpt.line}`}
    </div>
    {excerpt.lines.slice(0, shown ?? excerpt.lines.length).map((text, i) => (
      <div
        key={i}
        style={{
          fontFamily: FONT.mono,
          fontSize,
          lineHeight: 1.38,
          whiteSpace: "pre",
          background: lit.includes(i) ? tint(COLOR[concept]) : "transparent",
          boxShadow: lit.includes(i) ? `inset 3px 0 0 ${COLOR[concept]}` : "none",
        }}
      >
        {text || " "}
      </div>
    ))}
  </div>
);
