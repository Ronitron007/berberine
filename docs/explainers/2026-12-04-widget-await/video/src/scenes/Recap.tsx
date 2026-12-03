// Scene recap (script.md): the first picture again, now with widget_await, the path of one submit, and the rule card.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Ticket } from "../components/Pieces";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "recap";

const BOX_W = 290;
const GAP = (1728 - 5 * BOX_W) / 4;
const bx = (i: number) => 96 + i * (BOX_W + GAP);
const BOX_TOP = 250;
const BOX_H = 100;

const BOXES: { label: string; concept: Concept }[] = [
  { label: "page", concept: "page" },
  { label: "widget host", concept: "host" },
  { label: "change log", concept: "log" },
  { label: "widget_await", concept: "mcp" },
  { label: "agent", concept: "agent" },
];

const Box: React.FC<{ i: number; on: number; text?: string; dashed?: boolean; concept?: Concept }> = ({ i, on, text, dashed, concept }) => {
  const c = COLOR[concept ?? BOXES[i].concept];
  return (
    <div style={{ position: "absolute", left: bx(i), top: BOX_TOP, width: BOX_W, height: BOX_H, boxSizing: "border-box", border: `3px ${dashed ? "dashed" : "solid"} ${c}`, background: tint(c, 0.06 + 0.14 * on), borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 600, fontFamily: i === 3 ? FONT.mono : FONT.sans, color: COLOR.ink }}>
      {text ?? BOXES[i].label}
    </div>
  );
};

const Link: React.FC<{ i: number; p: number; concept: Concept }> = ({ i, p, concept }) => {
  const left = bx(i) + BOX_W + 6;
  const w = GAP - 12;
  return (
    <div style={{ position: "absolute", left, top: BOX_TOP + BOX_H / 2 - 2, width: w, height: 4 }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: w - 14, height: 4, background: COLOR.rule }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: (w - 14) * p, height: 4, background: COLOR[concept] }} />
      <div style={{ position: "absolute", right: 0, top: -9, width: 0, height: 0, borderTop: "11px solid transparent", borderBottom: "11px solid transparent", borderLeft: `16px solid ${p > 0.5 ? COLOR[concept] : COLOR.rule}` }} />
    </div>
  );
};

const rec = (seq: number) => data.records.find((r) => r.seq === seq)!;
const NOTE_TOP = 450;

export const Recap: React.FC = () => {
  const pic = useBeat(SCENE, 0);
  const click = useBeat(SCENE, 1);
  const write = useBeat(SCENE, 2);
  const callRec = usePhrase(SCENE, "call record", 2);
  const exists = useBeat(SCENE, 3);
  const hold = useBeat(SCENE, 4);
  const lands = usePhrase(SCENE, "lands", 4);
  const result = useBeat(SCENE, 5);
  const rule = useBeat(SCENE, 6);
  const r1 = useBeat(SCENE, 7);
  const r2 = useBeat(SCENE, 8);
  const body = data.answer.body;
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>The path of one submit</Title>

      <div style={{ opacity: pic }}>
        <Box i={0} on={click} />
        <Box i={1} on={write} />
        <Box i={2} on={callRec} />
        {exists > 0 ? <Box i={3} on={hold} /> : <Box i={3} on={0} text="?" dashed concept="fault" />}
        <Box i={4} on={result} />
        <Link i={0} p={click} concept="page" />
        <Link i={1} p={write} concept="host" />
        <Link i={2} p={lands} concept="log" />
        <Link i={3} p={result} concept="mcp" />
      </div>

      {/* The held call: from the agent through widget_await to the change log. */}
      <div style={{ opacity: hold }}>
        <div style={{ position: "absolute", left: bx(2) + BOX_W / 2, top: BOX_TOP + BOX_H + 22, width: bx(4) + BOX_W / 2 - (bx(2) + BOX_W / 2), height: 30, background: tint(COLOR.mcp, 0.25), borderLeft: `3px solid ${COLOR.mcp}`, borderRight: `3px solid ${COLOR.agent}` }} />
        <div style={{ position: "absolute", left: bx(2) + BOX_W / 2 + 12, top: BOX_TOP + BOX_H + 22, fontFamily: FONT.mono, fontSize: 24, lineHeight: "30px", color: COLOR.mcp }}>held call, open until the call record lands</div>
      </div>

      <Rise p={click} style={{ position: "absolute", left: bx(0), top: NOTE_TOP, width: BOX_W + GAP + 60 }}>
        <div style={{ fontSize: 24, color: COLOR.muted }}>{`${data.pageCall.method} ${data.pageCall.path}`}</div>
        <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.35 }}>
          {`"action": "${data.pageCall.body.action}"`}
          <br />
          {`"choice": "${data.pageCall.body.args.choice}"`}
        </div>
      </Rise>

      <div style={{ position: "absolute", left: bx(2) - 60, top: NOTE_TOP, display: "flex", flexDirection: "column", gap: 10 }}>
        <Rise p={write}>
          <Ticket record={rec(7)} />
        </Rise>
        <Rise p={callRec}>
          <Ticket record={rec(8)} />
        </Rise>
      </div>

      <Rise p={result} style={{ position: "absolute", left: bx(4) - 140, top: NOTE_TOP, width: BOX_W + 140 }}>
        <div style={{ fontSize: 24, color: COLOR.muted }}>tool result → the model</div>
        <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.35 }}>
          {`"status": "${body.status}"`}
          <br />
          {`"cursor": "${body.cursor}"`}
        </div>
        <div style={{ fontSize: 30, color: COLOR.agent, marginTop: 6 }}>the turn continues</div>
      </Rise>

      <Rise p={rule} style={{ position: "absolute", left: 96, right: 96, top: 720 }}>
        <div style={{ background: COLOR.panel, border: `3px solid ${COLOR.ink}`, borderRadius: 14, padding: "22px 32px" }}>
          <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 10 }}>the rule</div>
          <div style={{ fontSize: 40, lineHeight: 1.45, opacity: r1 }}>
            In core MCP, a <span style={{ color: COLOR.mcp, fontWeight: 600 }}>notification</span> reaches the <span style={{ fontWeight: 600 }}>client</span>.
          </div>
          <div style={{ fontSize: 40, lineHeight: 1.45, opacity: r2 }}>
            A <span style={{ color: COLOR.agent, fontWeight: 600 }}>tool result</span> reaches the <span style={{ fontWeight: 600 }}>model</span>.
          </div>
        </div>
      </Rise>

      <SourceTag>runs/claude-2026-12-03T17-46-30-002Z · changes.json, timing.json, page call of the person script</SourceTag>
    </Ground>
  );
};
