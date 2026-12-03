import React from "react";
import { COLOR, Concept, FONT, TYPE, tint } from "../style";

/** A record ticket (style.motif): seq on a tab, then the kind and the action. A call record has the call color. */
export const Ticket: React.FC<{
  record: { seq: number; kind: string; action?: string; outcome?: string; by?: string };
  showBy?: boolean;
  strike?: boolean;
  style?: React.CSSProperties;
}> = ({ record, showBy = false, strike = false, style }) => {
  const concept: Concept = record.kind === "call" ? "call" : "log";
  return (
    <div style={{ display: "inline-flex", fontFamily: FONT.mono, fontSize: TYPE.code, background: COLOR.panel, border: `2px solid ${COLOR[concept]}`, borderRadius: 6, ...style }}>
      <div style={{ background: COLOR[concept], color: COLOR.panel, padding: "4px 12px", fontWeight: 600 }}>{record.seq}</div>
      <div style={{ padding: "4px 14px", whiteSpace: "pre" }}>
        {record.kind}
        {record.action ? " " : ""}
        <span style={{ color: strike ? COLOR.fault : COLOR.ink, textDecoration: strike ? "line-through" : "none" }}>{record.action ?? ""}</span>
        {record.outcome ? ` ${record.outcome}` : ""}
        {showBy && record.by ? `  by ${record.by}` : ""}
      </div>
    </div>
  );
};

/** A box with a label, in the color of a concept. `on` lights it. */
export const Box: React.FC<{ concept: Concept; on?: boolean; children: React.ReactNode; style?: React.CSSProperties }> = ({ concept, on = true, children, style }) => (
  <div style={{ border: `3px solid ${on ? COLOR[concept] : COLOR.rule}`, background: on ? tint(COLOR[concept], 0.12) : COLOR.panel, borderRadius: 12, padding: "18px 24px", fontSize: TYPE.body, color: COLOR.ink, ...style }}>
    {children}
  </div>
);

/** A horizontal arrow of `width` px. */
export const Arrow: React.FC<{ width: number; color?: string; dashed?: boolean; label?: string; style?: React.CSSProperties }> = ({ width, color = COLOR.ink, dashed = false, label, style }) => {
  return (
    <div style={{ position: "relative", width, height: 40, ...style }}>
      <div style={{ position: "absolute", top: 19, left: 0, right: 14, borderTop: `3px ${dashed ? "dashed" : "solid"} ${color}` }} />
      <div style={{ position: "absolute", top: 11, right: 0, width: 0, height: 0, borderTop: "10px solid transparent", borderBottom: "10px solid transparent", borderLeft: `16px solid ${color}` }} />
      {label && <div style={{ position: "absolute", bottom: 38, left: 0, right: 0, textAlign: "center", fontFamily: FONT.mono, fontSize: 24, color }}>{label}</div>}
    </div>
  );
};

/** A table that shows its rows one by one: row i shows when shown > i. Cells are text; `mono` columns use the mono font. */
export const Table: React.FC<{
  head: string[];
  rows: string[][];
  shown?: number;
  mono?: number[];
  lit?: number;
  concept?: Concept;
  widths?: (number | string)[];
  fontSize?: number;
  style?: React.CSSProperties;
}> = ({ head, rows, shown, mono = [], lit, concept = "log", widths, fontSize = 30, style }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, overflow: "hidden", ...style }}>
    <div style={{ display: "flex", background: COLOR.paper, borderBottom: `2px solid ${COLOR.ink}` }}>
      {head.map((h, j) => (
        <div key={j} style={{ flex: widths ? `0 0 ${typeof widths[j] === "number" ? `${widths[j]}px` : widths[j]}` : 1, padding: "10px 18px", fontSize: 26, fontWeight: 600, color: COLOR.muted }}>{h}</div>
      ))}
    </div>
    {rows.slice(0, shown ?? rows.length).map((row, i) => (
      <div key={i} style={{ display: "flex", borderTop: i ? `1px solid ${COLOR.rule}` : "none", background: lit === i ? tint(COLOR[concept]) : "transparent" }}>
        {row.map((cell, j) => (
          <div key={j} style={{ flex: widths ? `0 0 ${typeof widths[j] === "number" ? `${widths[j]}px` : widths[j]}` : 1, padding: "10px 18px", fontSize, fontFamily: mono.includes(j) ? FONT.mono : FONT.sans, whiteSpace: "pre-wrap" }}>{cell}</div>
        ))}
      </div>
    ))}
  </div>
);

/** The visible label of an illustrative or inferred value (rules.show_the_data). */
export const Label: React.FC<{ kind: "illustrative" | "inferred" | "spec example"; style?: React.CSSProperties }> = ({ kind, style }) => (
  <div style={{ display: "inline-block", fontFamily: FONT.sans, fontSize: 24, fontWeight: 600, color: COLOR.fault, border: `2px solid ${COLOR.fault}`, borderRadius: 6, padding: "2px 10px", ...style }}>
    {kind}
  </div>
);

/** Prose text at body size, for a short line on the screen. */
export const Line: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = TYPE.body, color = COLOR.ink, style }) => (
  <div style={{ fontSize: size, color, lineHeight: 1.35, ...style }}>{children}</div>
);
