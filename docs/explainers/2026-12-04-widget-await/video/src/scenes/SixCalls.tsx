// Scene six_calls (script.md): the six tool calls of the first run, with their real arguments, the modes, and the cursor.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Table } from "../components/Pieces";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "six_calls";

const CALLS = data.toolCalls;
const ROW_TOP = 222;
const ROW_H = 58;

/** Field spans of an argument object, each one lit in its own beat. */
const Args: React.FC<{ input: Record<string, unknown>; lit?: string[]; concept?: Concept }> = ({ input, lit = [], concept = "mcp" }) => {
  const keys = Object.keys(input);
  if (keys.length === 0) return <span style={{ color: COLOR.muted }}>{"{}"}</span>;
  return (
    <span>
      {"{"}
      {keys.map((k, i) => {
        const on = lit.includes(k);
        return (
          <span key={k} style={{ background: on ? tint(COLOR[concept]) : "transparent", boxShadow: on ? `inset 0 -3px 0 ${COLOR[concept]}` : "none" }}>
            {`"${k}": ${JSON.stringify(input[k])}`}
            {i < keys.length - 1 ? ", " : ""}
          </span>
        );
      })}
      {"}"}
    </span>
  );
};

/** Where each call row starts and the beat or phrase that shows it. */
const useRowIn = (i: number): number => {
  const r0 = usePhrase(SCENE, "deepWidgets modes", 1);
  const r1 = usePhrase(SCENE, "the guide of the mode interact", 5);
  const r2 = usePhrase(SCENE, "widget list", 5);
  const r3 = usePhrase(SCENE, "widget describe", 5);
  const r4 = useBeat(SCENE, 9);
  const r5 = useBeat(SCENE, 13);
  return [r0, r1, r2, r3, r4, r5][i];
};

const Row: React.FC<{ i: number }> = ({ i }) => {
  const p = useRowIn(i);
  const c = CALLS[i];
  const isAwait = c.name === "widget_await";
  const filters = useBeat(SCENE, 9, 30) > 0;
  const limit = useBeat(SCENE, 10) > 0;
  const lit = limit ? ["timeoutMs"] : filters ? ["slugs", "kinds", "actions"] : [];
  const top = ROW_TOP + i * ROW_H + (i > 4 ? ROW_H : 0);
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top, display: "flex", fontFamily: FONT.mono, fontSize: 30, lineHeight: "50px" }}>
      <div style={{ width: 54, flex: "0 0 54px", color: COLOR.muted }}>{i + 1}</div>
      <div style={{ width: 340, flex: "0 0 340px", color: COLOR.agent, fontWeight: 600 }}>{c.name}</div>
      <div style={{ whiteSpace: "pre-wrap", flex: 1, overflowWrap: "anywhere" }}>
        <Args input={c.input as Record<string, unknown>} lit={isAwait ? lit : []} />
      </div>
    </Rise>
  );
};

/** The bracket of the three calls of one model answer (rows 2 to 4). */
const OneAnswer: React.FC = () => {
  const p = useBeat(SCENE, 4);
  const top = ROW_TOP + 1 * ROW_H;
  return (
    <Rise p={p} style={{ position: "absolute", left: 1290, top, height: ROW_H * 3 - 8, display: "flex", alignItems: "center", gap: 16 }}>
      <div style={{ width: 18, height: "100%", borderTop: `3px solid ${COLOR.agent}`, borderBottom: `3px solid ${COLOR.agent}`, borderRight: `3px solid ${COLOR.agent}` }} />
      <div style={{ fontSize: 30, color: COLOR.agent, fontWeight: 600 }}>one model answer</div>
    </Rise>
  );
};

const BOTTOM = 650;

const Modes: React.FC = () => {
  const p = useBeat(SCENE, 2);
  const off = useBeat(SCENE, 3) > 0;
  const rows = data.modes.map((m) => [m.name, m.goal, m.setting ?? "always on"]);
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: BOTTOM }}>
      <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 8 }}>result of deepwidgets_modes · each mode is a group of tools</div>
      <Table head={["mode", "goal", "setting"]} rows={rows} mono={[0, 2]} widths={[220, 1080, 424]} lit={off ? 0 : undefined} concept="agent" fontSize={30} />
    </Rise>
  );
};

const Cursor: React.FC = () => {
  const p = useBeat(SCENE, 6);
  const order = useBeat(SCENE, 8);
  const cursor = data.listWidgets.response.result.structuredContent.cursor;
  const [epoch, seq] = cursor.split(":");
  const guideLine = data.guide.split("\n").find((l) => l.includes("Get the cursor before"))!.replace(/^-\s*/, "");
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: BOTTOM }}>
      <div style={{ display: "flex", gap: 40, alignItems: "flex-end" }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 24px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted }}>widget_list · structuredContent.cursor</div>
          <div style={{ display: "flex", gap: 8, fontFamily: FONT.mono, fontSize: 48, fontWeight: 600, color: COLOR.log, marginTop: 4 }}>
            <div style={{ textAlign: "center" }}>
              {epoch}
              <div style={{ fontFamily: FONT.sans, fontSize: 24, fontWeight: 400, color: COLOR.muted }}>epoch</div>
            </div>
            <div>:</div>
            <div style={{ textAlign: "center" }}>
              {seq}
              <div style={{ fontFamily: FONT.sans, fontSize: 24, fontWeight: 400, color: COLOR.muted }}>last seq</div>
            </div>
          </div>
        </div>
        <div style={{ fontSize: 34, paddingBottom: 30 }}>
          widget_list <span style={{ color: COLOR.muted }}>→</span> cursor, <span style={{ color: COLOR.muted }}>then</span> widget_describe <span style={{ color: COLOR.muted }}>→</span> state
        </div>
      </div>
      <Rise p={order} style={{ marginTop: 24 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "12px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted }}>widget_guide · mode interact</div>
          <div style={{ fontSize: 34, background: tint(COLOR.log, 0.12) }}>{guideLine}</div>
        </div>
      </Rise>
    </Rise>
  );
};

const AwaitNotes: React.FC = () => {
  const p = useBeat(SCENE, 9, 30);
  const noExclude = useBeat(SCENE, 11);
  const noWrite = useBeat(SCENE, 12);
  const props = data.tools.widget_await.inputSchema.properties;
  const set = Object.keys(CALLS[4].input);
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: BOTTOM }}>
      <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 10 }}>inputs of widget_await (tools/list) · set in call 5, or not set</div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {Object.keys(props).map((k) => {
          const isSet = set.includes(k);
          const isExclude = k === "excludeSelf";
          return (
            <div key={k} style={{ fontFamily: FONT.mono, fontSize: 30, padding: "6px 16px", borderRadius: 8, border: `3px ${isSet ? "solid" : "dashed"} ${isSet ? COLOR.mcp : isExclude && noExclude > 0 ? COLOR.fault : COLOR.rule}`, color: isSet ? COLOR.ink : COLOR.muted }}>
              {k}
              {isSet ? "" : " (not set)"}
            </div>
          );
        })}
      </div>
      <Rise p={noWrite} style={{ marginTop: 24, fontSize: 34 }}>
        No widget_call in the six calls: the agent did not write, so it needed no excludeSelf.
      </Rise>
    </Rise>
  );
};

export const SixCalls: React.FC = () => {
  const modes = useBetween(SCENE, 2, 6);
  const cursor = useBetween(SCENE, 6, 9);
  const notes = useBetween(SCENE, 9, 99);
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" awaited />
      <Title>Six tool calls</Title>
      {CALLS.map((_, i) => (
        <Row key={i} i={i} />
      ))}
      <OneAnswer />
      {modes && <Modes />}
      {cursor && <Cursor />}
      {notes && <AwaitNotes />}
      <SourceTag>runs/claude-2026-12-03T17-46-30-002Z · summary.json toolCalls, agent-mcp.jsonl (tools/list, widget_list, widget_guide)</SourceTag>
    </Ground>
  );
};
