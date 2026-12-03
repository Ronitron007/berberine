// Scene the_gap (script.md): the review widget, one submit, then the path built box by box. The last part is empty.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { JsonPanel } from "../components/Json";
import { Outline } from "../components/Outline";
import { Arrow, Ticket } from "../components/Pieces";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "the_gap";

const before = data.describe.response.result.structuredContent.state;
const after = data.pageCall.answer.result;
// Button labels of the widget program (`widget/src/index.ts`, PROGRAM): Button("Save Basic draft", …), Button("Submit Pro", …).
const PROGRAM_TEXT = data.code.program.lines.join("\n");
const BUTTONS = { draft: /Button\("([^"]+)", Action\(\[@Run\(draft\)/.exec(PROGRAM_TEXT)![1], submit: /Button\("([^"]+)", Action\(\[@Run\(send\)/.exec(PROGRAM_TEXT)![1] };

const flatJson = (v: unknown) => JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ');

const ReviewCard: React.FC<{ pressed: number; status: string }> = ({ pressed, status }) => (
  <div style={{ width: 640, background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 16, padding: "28px 32px" }}>
    <div style={{ fontSize: 44, fontWeight: 600 }}>{before.title}</div>
    <div style={{ fontSize: 26, color: COLOR.muted, marginTop: 4 }}>Review</div>
    <div style={{ marginTop: 26, padding: "14px 18px", border: `1px solid ${COLOR.rule}`, borderRadius: 10 }}>
      <div style={{ fontSize: 26, color: COLOR.muted }}>Status</div>
      <div style={{ fontFamily: FONT.mono, fontSize: 34, fontWeight: 600, color: status === "complete" ? COLOR.page : COLOR.ink }}>{status}</div>
    </div>
    <div style={{ display: "flex", gap: 18, marginTop: 26 }}>
      <div style={{ fontSize: 30, padding: "12px 22px", border: `2px solid ${COLOR.ink}`, borderRadius: 10 }}>{BUTTONS.draft}</div>
      <div
        style={{
          fontSize: 30,
          padding: "12px 22px",
          borderRadius: 10,
          background: COLOR.ink,
          color: COLOR.panel,
          boxShadow: pressed > 0 ? `0 0 0 ${6 * pressed}px ${tint(COLOR.page, 0.6)}` : "none",
          transform: `scale(${1 - 0.04 * Math.sin(Math.PI * Math.min(pressed, 1))})`,
        }}
      >
        {BUTTONS.submit}
      </div>
    </div>
  </div>
);

const BOX_W = 264;
const GAP_W = 102;
const boxX = (i: number) => 96 + i * (BOX_W + GAP_W);
const ROW_Y = 290;
const ROW_H = 130;

const PathBox: React.FC<{ i: number; p: number; concept: Concept; dashed?: boolean; children: React.ReactNode }> = ({ i, p, concept, dashed = false, children }) => (
  <Rise p={p} style={{ position: "absolute", left: boxX(i), top: ROW_Y, width: BOX_W, height: ROW_H }}>
    <div
      style={{
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        border: `3px ${dashed ? "dashed" : "solid"} ${COLOR[concept]}`,
        background: dashed ? COLOR.paper : tint(COLOR[concept], 0.12),
        borderRadius: 12,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 40,
        fontWeight: 600,
        color: dashed ? COLOR[concept] : COLOR.ink,
      }}
    >
      {children}
    </div>
  </Rise>
);

const PathArrow: React.FC<{ i: number; p: number; fault?: boolean }> = ({ i, p, fault = false }) => (
  <div style={{ position: "absolute", left: boxX(i) + BOX_W + 6, top: ROW_Y + ROW_H / 2 - 20, opacity: p }}>
    <Arrow width={GAP_W - 12} color={fault ? COLOR.fault : COLOR.ink} dashed={fault} />
  </div>
);

export const TheGap: React.FC = () => {
  const card = useBeat(SCENE, 0);
  const press = usePhrase(SCENE, "presses Submit", 1);
  const agent = useBeat(SCENE, 2);
  const nothing1 = useBeat(SCENE, 3);
  const phase1Out = useBeat(SCENE, 5);

  const page = usePhrase(SCENE, "The page of the widget", 6);
  const host = usePhrase(SCENE, "the widget host", 6);
  const click = usePhrase(SCENE, "sends the click", 6);
  const hostDef = useBeat(SCENE, 7);
  const state = usePhrase(SCENE, "writes the new state", 8);
  const log = usePhrase(SCENE, "adds lines to the change log", 8);
  const logDef = useBeat(SCENE, 9);
  const empty = useBeat(SCENE, 10);
  const nothing = useBeat(SCENE, 11);

  const status = press > 0.5 ? after.status : before.status;
  const tickets = data.records.filter((r) => r.action === "submit");

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" />
      <Title>{phase1Out < 0.5 ? "A person submits. The agent does not know." : "The whole path"}</Title>

      {/* part one: the widget, the submit, the agent that waits */}
      <div style={{ opacity: 1 - phase1Out }}>
        <Rise p={card} style={{ position: "absolute", left: 96, top: 250 }}>
          <ReviewCard pressed={press} status={status} />
        </Rise>
        <Rise p={press} style={{ position: "absolute", left: 790, top: 250 }}>
          <JsonPanel label="state after Submit (answer.result)" value={after} lit={["choice"]} concept="page" />
        </Rise>
        <Rise p={agent} style={{ position: "absolute", left: 1440, top: 300, width: 384 }}>
          <div style={{ border: `3px solid ${COLOR.agent}`, background: tint(COLOR.agent, 0.12), borderRadius: 12, padding: "22px 24px" }}>
            <div style={{ fontSize: 40, fontWeight: 600 }}>agent</div>
            <div style={{ fontSize: 30, marginTop: 8 }}>must read</div>
            <div style={{ fontFamily: FONT.mono, fontSize: 30 }}>"choice"</div>
          </div>
        </Rise>
        <div style={{ position: "absolute", left: 1300, top: 360, opacity: nothing1 }}>
          <Arrow width={128} color={COLOR.fault} dashed />
          <div style={{ position: "absolute", left: 0, width: 128, top: 50, textAlign: "center", fontSize: 54, fontWeight: 600, color: COLOR.fault }}>?</div>
        </div>
        <Rise p={nothing1} style={{ position: "absolute", left: 790, top: 640, fontSize: 34, color: COLOR.fault }}>
          Nothing tells the agent that the person pressed the button.
        </Rise>
      </div>

      {/* part two: the path, box by box */}
      <PathBox i={0} p={page} concept="page">page</PathBox>
      <PathArrow i={0} p={host} />
      <PathBox i={1} p={host} concept="host">widget host</PathBox>
      <PathArrow i={1} p={log} />
      <PathBox i={2} p={log} concept="log">change log</PathBox>
      <PathArrow i={2} p={empty} fault />
      <PathBox i={3} p={empty} concept="fault" dashed>?</PathBox>
      <PathArrow i={3} p={empty} fault />
      <PathBox i={4} p={empty} concept="agent">agent</PathBox>

      <Rise p={nothing} style={{ position: "absolute", left: boxX(2) + BOX_W, width: BOX_W + 2 * GAP_W, top: ROW_Y + ROW_H + 14, textAlign: "center", fontFamily: FONT.mono, fontSize: 34, fontWeight: 600, color: COLOR.fault }}>
        nothing
      </Rise>

      <Rise p={click} style={{ position: "absolute", left: 96, top: 480 }}>
        <JsonPanel label={`the click: ${data.pageCall.method} ${data.pageCall.path}`} value={data.pageCall.body} concept="page" />
      </Rise>
      <Rise p={hostDef} style={{ position: "absolute", left: boxX(1), top: 640, fontSize: 30 }}>
        <span style={{ fontWeight: 600, color: COLOR.host }}>widget host</span>: the deepWidgets process that runs the server code of each widget
      </Rise>
      <Rise p={state} style={{ position: "absolute", left: boxX(1), top: 696 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "12px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 4 }}>new state</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, whiteSpace: "pre" }}>{flatJson(after)}</div>
        </div>
      </Rise>
      <Rise p={log} style={{ position: "absolute", left: boxX(2) - 120, top: 862, display: "flex", gap: 16 }}>
        {tickets.map((r) => (
          <Ticket key={r.seq} record={r} />
        ))}
      </Rise>
      <Rise p={logDef} style={{ position: "absolute", left: boxX(2) - 120, top: 930, fontSize: 30 }}>
        <span style={{ fontWeight: 600, color: COLOR.log }}>change log</span>: the list of each change, in order
      </Rise>

      <SourceTag>widget/src/index.ts (PROGRAM) · run/agent-mcp.jsonl (widget_describe state) · run/events.jsonl (answer) · run/changes.json</SourceTag>
    </Ground>
  );
};
