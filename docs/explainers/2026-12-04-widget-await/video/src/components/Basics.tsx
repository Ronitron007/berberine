import React from "react";
import { AbsoluteFill } from "remotion";
import { COLOR, FONT, LAYOUT, RISE_PX, TYPE } from "../style";

export const Ground: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: COLOR.paper, color: COLOR.ink, fontFamily: FONT.sans }}>{children}</AbsoluteFill>
);

export const Title: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: "absolute", top: 120, left: LAYOUT.margin, fontSize: TYPE.title, fontWeight: 600, letterSpacing: -0.5 }}>{children}</div>
);

/** Enter with opacity and a rise of RISE_PX (style.motion). `p` is a beat value from 0 to 1. */
export const Rise: React.FC<{ p: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ p, style, children }) => (
  <div style={{ ...style, opacity: p, transform: `translateY(${(1 - p) * RISE_PX}px)` }}>{children}</div>
);

/** The source tag of style.motif. Opacity only, so it never moves off screen. */
export const SourceTag: React.FC<{ children: React.ReactNode; p?: number }> = ({ children, p = 1 }) => (
  <div style={{ position: "absolute", left: LAYOUT.margin, bottom: 30, fontFamily: FONT.mono, fontSize: TYPE.source, color: COLOR.muted, opacity: p }}>
    source: {children}
  </div>
);
