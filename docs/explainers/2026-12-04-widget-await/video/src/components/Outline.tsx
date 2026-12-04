import React from "react";
import { COLOR, Concept, FONT, LAYOUT, tint } from "../style";

const BOXES: { key: string; label: string; concept: Concept }[] = [
  { key: "page", label: "page", concept: "page" },
  { key: "host", label: "widget host", concept: "host" },
  { key: "log", label: "change log", concept: "log" },
  { key: "gap", label: "?", concept: "fault" },
  { key: "agent", label: "agent", concept: "agent" },
];

/** The outline strip of style.motif: five boxes, the box of the scene lit. With `awaited`, "?" reads widget_await. */
export const Outline: React.FC<{ lit: string; awaited?: boolean }> = ({ lit, awaited = false }) => (
  <div style={{ position: "absolute", top: 28, left: LAYOUT.margin, right: LAYOUT.margin, display: "flex", alignItems: "center", gap: 14 }}>
    {BOXES.map((box, i) => {
      const concept: Concept = box.key === "gap" && awaited ? "mcp" : box.concept;
      const on = box.key === lit;
      return (
        <React.Fragment key={box.key}>
          {i > 0 && <div style={{ flex: "0 0 36px", height: 2, background: COLOR.muted }} />}
          <div
            style={{
              flex: 1,
              padding: "10px 0",
              textAlign: "center",
              fontFamily: box.key === "gap" && awaited ? FONT.mono : FONT.sans,
              fontSize: 26,
              fontWeight: on ? 600 : 400,
              color: on ? COLOR.ink : COLOR.muted,
              border: `2px solid ${on ? COLOR[concept] : COLOR.rule}`,
              background: on ? tint(COLOR[concept]) : "transparent",
              borderRadius: 8,
            }}
          >
            {box.key === "gap" && awaited ? "widget_await" : box.label}
          </div>
        </React.Fragment>
      );
    })}
  </div>
);
