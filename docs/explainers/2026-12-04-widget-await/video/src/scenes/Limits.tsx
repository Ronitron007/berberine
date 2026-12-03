// Scene limits (script.md): four limit cards, each with its data from data.json.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Label } from "../components/Pieces";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat } from "../timing";

const SCENE = "limits";

const CARD_W = 846;
const CARD_H = 375;
const POS = [
  { left: 96, top: 214 },
  { left: 96 + CARD_W + 36, top: 214 },
  { left: 96, top: 214 + CARD_H + 22 },
  { left: 96 + CARD_W + 36, top: 214 + CARD_H + 22 },
];

const Card: React.FC<{ k: number; title: string; concept: Concept; p: number; children: React.ReactNode }> = ({ k, title, concept, p, children }) => (
  <Rise p={p} style={{ position: "absolute", ...POS[k], width: CARD_W, height: CARD_H }}>
    <div style={{ height: "100%", boxSizing: "border-box", background: COLOR.panel, border: `3px solid ${COLOR[concept]}`, borderRadius: 12, padding: "16px 24px" }}>
      <div style={{ fontSize: 34, fontWeight: 600, marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  </Rise>
);

const mono = (size = 30): React.CSSProperties => ({ fontFamily: FONT.mono, fontSize: size, lineHeight: 1.38 });

const LogCard: React.FC = () => {
  const p = useBeat(SCENE, 1);
  const push = useBeat(SCENE, 2);
  const reset = useBeat(SCENE, 3);
  const c = data.code.changeLogSize;
  return (
    <Card k={0} title="One change log for all widgets" concept="log" p={p}>
      <div style={{ fontSize: 24, color: COLOR.muted }}>{`${c.file} @ ${c.commit} · line ${c.line}`}</div>
      <div style={{ ...mono(), background: tint(COLOR.log), boxShadow: `inset 3px 0 0 ${COLOR.log}`, paddingLeft: 8 }}>{c.lines[0]}</div>
      <div style={{ marginTop: 18, fontSize: 30, opacity: push }}>A busy widget can push the records of a quiet widget out.</div>
      <div style={{ marginTop: 14, display: "flex", gap: 14, alignItems: "baseline", opacity: reset }}>
        <span style={{ fontSize: 30 }}>A slow agent gets</span>
        <span style={{ ...mono(), color: COLOR.fault, fontWeight: 600 }}>status "reset"</span>
      </div>
    </Card>
  );
};

const OutcomeCard: React.FC = () => {
  const p = useBeat(SCENE, 4);
  const wake = useBeat(SCENE, 5);
  const props = Object.keys(data.tools.widget_await.inputSchema.properties);
  return (
    <Card k={1} title="No filter on the outcome" concept="fault" p={p}>
      <div style={{ fontSize: 24, color: COLOR.muted }}>tools/list · widget_await · inputSchema.properties</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 12px", marginTop: 8 }}>
        {props.map((k) => (
          <span key={k} style={{ ...mono(), padding: "2px 10px", border: `2px solid ${COLOR.mcp}`, borderRadius: 6 }}>{k}</span>
        ))}
        <span style={{ ...mono(), padding: "2px 10px", border: `2px dashed ${COLOR.fault}`, borderRadius: 6, color: COLOR.fault }}>
          {props.includes("outcome") ? "outcome" : "no outcome"}
        </span>
      </div>
      <div style={{ marginTop: 18, fontSize: 30, opacity: wake }}>A failed submit also wakes the agent. The agent must check outcome itself.</div>
    </Card>
  );
};

const GuideCard: React.FC = () => {
  const p = useBeat(SCENE, 6);
  const desc = useBeat(SCENE, 7);
  const skip = useBeat(SCENE, 8);
  const line = data.guide.split("\n").find((l) => l.includes("To wait for a submission"))!.replace(/^-\s*/, "");
  return (
    <Card k={2} title="The submission rule is only in the guide" concept="call" p={p}>
      <div style={{ fontSize: 24, color: COLOR.muted }}>widget_guide · mode interact</div>
      <div style={{ fontSize: 30, lineHeight: 1.35, background: tint(COLOR.call, 0.12), padding: "2px 8px" }}>{line}</div>
      <div style={{ ...mono(), marginTop: 14, color: COLOR.fault, opacity: desc }}>{`widget_await description has "kind call": ${String(data.awaitDescription.includes("kind call"))}`}</div>
      <div style={{ marginTop: 12, fontSize: 30, opacity: skip }}>A model that skips the guide does not get it.</div>
    </Card>
  );
};

const TurnCard: React.FC = () => {
  const p = useBeat(SCENE, 9);
  const idle = useBeat(SCENE, 10);
  const chain = useBeat(SCENE, 11);
  const again = useBeat(SCENE, 12);
  const max = data.tools.widget_await.inputSchema.properties.timeoutMs.maximum;
  const bar = (w: number, color: string, text: string, dashed = false) => (
    <div style={{ width: w, height: 40, boxSizing: "border-box", border: `3px ${dashed ? "dashed" : "solid"} ${color}`, background: dashed ? "transparent" : tint(color, 0.2), borderRadius: 6, ...mono(24), lineHeight: "34px", paddingLeft: 8, color, whiteSpace: "nowrap", overflow: "hidden" }}>{text}</div>
  );
  return (
    <Card k={3} title="A held call works only in a turn" concept="agent" p={p}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        {bar(300, COLOR.agent, "turn: call held")}
        <div style={{ opacity: idle, display: "flex", gap: 12, alignItems: "center" }}>
          {bar(440, COLOR.fault, "idle chat: no open request", true)}
        </div>
      </div>
      <div style={{ marginTop: 22, opacity: chain }}>
        <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>{`a long wait · each call at most timeoutMs ${max}`}</div>
        <div style={{ display: "flex", gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ opacity: i === 0 ? 1 : again }}>{bar(240, COLOR.mcp, "widget_await")}</div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 16, marginTop: 10, alignItems: "center", opacity: again }}>
          <span style={{ fontSize: 30, color: COLOR.mcp }}>after each timeout, the agent calls again</span>
          <Label kind="illustrative" />
        </div>
      </div>
    </Card>
  );
};

export const Limits: React.FC = () => (
  <Ground>
    <Audio src={staticFile(`audio/${SCENE}.wav`)} />
    <Outline lit="log" awaited />
    <Title>The limits</Title>
    <LogCard />
    <OutcomeCard />
    <GuideCard />
    <TurnCard />
    <SourceTag>widgets/src/index.ts @ 03bdb67d2d · runs/claude-2026-12-03T17-46-30-002Z/agent-mcp.jsonl (tools/list, widget_guide)</SourceTag>
  </Ground>
);
