// Scene the_rule (script.md): two lanes. A notification stops at the client; a tool result reaches the model. Then the rule.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween } from "../timing";

const SCENE = "the_rule";

const Node: React.FC<{ concept: Concept; on?: boolean; w?: number; children: React.ReactNode }> = ({ concept, on = false, w = 250, children }) => (
  <div style={{ width: w, boxSizing: "border-box", border: `3px solid ${COLOR[concept]}`, background: tint(COLOR[concept], on ? 0.3 : 0.1), borderRadius: 12, padding: "18px 16px", textAlign: "center", fontSize: 34, fontWeight: 600 }}>{children}</div>
);

const Link: React.FC<{ w: number; color: string; dashed?: boolean; cross?: boolean }> = ({ w, color, dashed = false, cross = false }) => (
  <div style={{ position: "relative", width: w, height: 40, margin: "0 10px" }}>
    <div style={{ position: "absolute", top: 19, left: 0, right: 14, borderTop: `3px ${dashed ? "dashed" : "solid"} ${color}` }} />
    <div style={{ position: "absolute", top: 11, right: 0, width: 0, height: 0, borderTop: "10px solid transparent", borderBottom: "10px solid transparent", borderLeft: `16px solid ${color}` }} />
    {cross && <div style={{ position: "absolute", top: -14, left: 0, right: 0, textAlign: "center", fontSize: 48, fontWeight: 600, color: COLOR.fault }}>✕</div>}
  </div>
);

export const TheRule: React.FC = () => {
  const turn = useBeat(SCENE, 1);
  const steps = useBeat(SCENE, 2);
  const laneA = useBeat(SCENE, 3);
  const acts = useBeat(SCENE, 4);
  const laneB = useBeat(SCENE, 5);
  const noTurn = useBeat(SCENE, 6);
  const noShow = useBeat(SCENE, 7);
  const core = useBeat(SCENE, 8);
  const coreOut = useBeat(SCENE, 11);
  const sure = useBetween(SCENE, 9, 11);
  const rule1 = useBeat(SCENE, 11);
  const rule2 = useBeat(SCENE, 12);
  const lanesDim = 1 - 0.55 * rule1;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" />
      <Title>The rule</Title>

      <Rise p={turn} style={{ position: "absolute", left: 96, top: 230, display: "flex", alignItems: "center", gap: 20 }}>
        <div style={{ fontSize: 34 }}>
          <span style={{ fontWeight: 600, color: COLOR.agent }}>turn</span> = one round of work by the model:
        </div>
        {["reads its input", "uses tools", "stops"].map((s, i) => (
          <div key={s} style={{ opacity: steps, fontSize: 30, padding: "8px 18px", border: `2px solid ${COLOR.agent}`, borderRadius: 8, background: COLOR.panel }}>
            {i + 1 < 3 ? s : s}
          </div>
        ))}
      </Rise>

      <div style={{ opacity: lanesDim }}>
        <Rise p={laneA} style={{ position: "absolute", left: 96, top: 360, display: "flex", alignItems: "center" }}>
          <div style={{ width: 300, fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR.mcp }}>tool result</div>
          <Link w={160} color={COLOR.mcp} />
          <Node concept="mcp">client</Node>
          <Link w={160} color={COLOR.agent} />
          <Node concept="agent" on={sure || acts > 0}>model</Node>
          <div style={{ marginLeft: 24, fontSize: 30, opacity: acts, color: COLOR.call, fontWeight: 600, width: 420 }}>in a turn: the model acts on it</div>
        </Rise>
        {sure && (
          <div style={{ position: "absolute", left: 90, top: 345, width: 1734, height: 110, border: `3px solid ${COLOR.call}`, borderRadius: 14 }} />
        )}

        <Rise p={laneB} style={{ position: "absolute", left: 96, top: 520, display: "flex", alignItems: "center" }}>
          <div style={{ width: 300, fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR.mcp }}>notification</div>
          <Link w={160} color={COLOR.mcp} />
          <Node concept="mcp">client</Node>
          <div style={{ width: 8, height: 90, background: COLOR.fault, marginLeft: 12 }} />
          <div style={{ opacity: noShow, display: "flex", alignItems: "center" }}>
            <Link w={140} color={COLOR.fault} dashed cross />
            <Node concept="agent">model</Node>
          </div>
        </Rise>
        <div style={{ position: "absolute", left: 396, top: 640, fontSize: 30, color: COLOR.fault }}>
          <Rise p={noTurn}>The MCP specification does not tell the client to start a turn.</Rise>
          <Rise p={noShow} style={{ marginTop: 8 }}>
            It does not tell the client to show the notification to the model.
          </Rise>
        </div>
      </div>

      <Rise p={core * (1 - coreOut)} style={{ position: "absolute", left: 96, top: 800, fontSize: 34 }}>
        <span style={{ fontWeight: 600 }}>core MCP</span> = MCP with no extensions
        <div style={{ opacity: useBeat(SCENE, 9), marginTop: 12, color: COLOR.call }}>
          one sure way to reach the model: <span style={{ fontWeight: 600 }}>answer a tool request that the model made</span>
        </div>
      </Rise>

      <Rise p={rule1} style={{ position: "absolute", left: 96, right: 96, top: 790 }}>
        <div style={{ background: COLOR.panel, border: `3px solid ${COLOR.ink}`, borderRadius: 14, padding: "22px 32px", fontSize: 40, lineHeight: 1.45 }}>
          <div>
            A notification about a resource reaches <span style={{ color: COLOR.mcp, fontWeight: 600 }}>the client</span>.
          </div>
          <div style={{ opacity: rule2 }}>
            A tool result reaches <span style={{ color: COLOR.agent, fontWeight: 600 }}>the model</span>.
          </div>
        </div>
      </Rise>

      <SourceTag>MCP specification 2026-07-28 (core, no extensions) · the rule of this video</SourceTag>
    </Ground>
  );
};
