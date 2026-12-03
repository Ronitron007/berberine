// Scene the_timeline (script.md): one submit of the real run on a clock. Every value comes from data.json.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { JsonPanel } from "../components/Json";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween } from "../timing";

const SCENE = "the_timeline";

const AXIS = { left: 96, right: 1240, y: 760, seconds: 6 };
const x = (s: number) => AXIS.left + (s / AXIS.seconds) * (AXIS.right - AXIS.left);
const LEVEL_PX = 70;

type Rec = (typeof data.records)[number];
const at = (seq: number) => data.relative.records.find((r) => r.seq === seq)!.s;
const rec = (seq: number): Rec => data.records.find((r) => r.seq === seq)!;

/** Where each record sits: its level above the axis, and the beat that drops it. */
const PLACE: Record<number, { level: number; beat: number }> = {
  4: { level: 1, beat: 2 },
  5: { level: 2, beat: 2 },
  6: { level: 1, beat: 5 },
  7: { level: 2, beat: 6 },
  8: { level: 3, beat: 6 },
};

const RecordMark: React.FC<{ seq: number; mismatch?: boolean }> = ({ seq, mismatch = false }) => {
  const { level, beat } = PLACE[seq];
  const p = useBeat(SCENE, beat, seq === 5 || seq === 8 ? 6 : 0);
  const r = rec(seq);
  const concept: Concept = r.kind === "call" ? "call" : "log";
  const top = AXIS.y - level * LEVEL_PX;
  const cx = x(at(seq));
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: cx - 1, top: top + 30, width: 2, height: AXIS.y - top - 30, background: COLOR[concept] }} />
      <div style={{ position: "absolute", left: cx - 9, top: AXIS.y - 9, width: 18, height: 18, borderRadius: 9, background: COLOR[concept] }} />
      <div
        style={{
          position: "absolute",
          right: 1920 - cx - 2,
          top,
          display: "flex",
          alignItems: "stretch",
          fontFamily: FONT.mono,
          fontSize: 30,
          background: COLOR.panel,
          border: `2px solid ${COLOR[concept]}`,
          borderRadius: 6,
          transform: `translateY(${(1 - p) * -30}px)`,
        }}
      >
        <div style={{ background: COLOR[concept], color: COLOR.panel, padding: "4px 10px", fontWeight: 600 }}>{seq}</div>
        <div style={{ padding: "4px 12px", whiteSpace: "pre" }}>
          {r.kind} <span style={{ color: mismatch ? COLOR.fault : COLOR.ink, textDecoration: mismatch ? "line-through" : "none" }}>{r.action}</span>
          {"outcome" in r ? ` ${String(r.outcome)}` : ""}
        </div>
      </div>
    </div>
  );
};

const Axis: React.FC = () => {
  const p = useBeat(SCENE, 1);
  const ticks = Array.from({ length: AXIS.seconds + 1 }, (_, i) => i);
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: AXIS.left, top: AXIS.y - 1, width: (AXIS.right - AXIS.left) * p, height: 2, background: COLOR.ink }} />
      {ticks.map((s) => (
        <div key={s} style={{ position: "absolute", left: x(s) - 30, top: AXIS.y + 14, width: 60, textAlign: "center", fontFamily: FONT.mono, fontSize: 28, color: COLOR.muted }}>
          {s} s
        </div>
      ))}
    </div>
  );
};

/** The band of the held wait, from 0 s. Its end moves to each new record, then to the answer. */
const HeldBand: React.FC = () => {
  const p = useBeat(SCENE, 1);
  const b2 = useBeat(SCENE, 2);
  const b5 = useBeat(SCENE, 5);
  const b7 = useBeat(SCENE, 7);
  const endS = 0.3 + b2 * (at(4) - 0.3) + b5 * (at(6) - at(4)) + b7 * (data.relative.answer - at(6));
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: AXIS.left, top: AXIS.y + 58, width: x(endS) - AXIS.left, height: 30, background: tint(COLOR.mcp, 0.25), borderLeft: `3px solid ${COLOR.mcp}` }} />
      <div style={{ position: "absolute", left: AXIS.left + 12, top: AXIS.y + 58, fontFamily: FONT.mono, fontSize: 24, lineHeight: "30px", color: COLOR.mcp, whiteSpace: "pre" }}>widget_await held</div>
    </div>
  );
};

const Gap: React.FC<{ from: number; to: number; text: string; beat: number; y: number; concept: Concept }> = ({ from, to, text, beat, y, concept }) => {
  const p = useBeat(SCENE, beat, 8);
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: x(from), top: y, width: Math.max(x(to) - x(from), 3), height: 12, borderLeft: `3px solid ${COLOR[concept]}`, borderRight: `3px solid ${COLOR[concept]}`, borderBottom: `3px solid ${COLOR[concept]}` }} />
      <div style={{ position: "absolute", right: 1920 - x(from) + 14, top: y - 12, fontFamily: FONT.mono, fontSize: 28, fontWeight: 600, color: COLOR[concept] }}>{text}</div>
    </div>
  );
};

const AnswerMark: React.FC = () => {
  const p = useBeat(SCENE, 7);
  const cx = x(data.relative.answer);
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: cx - 1, top: AXIS.y - 260, width: 3, height: 260 + 92, background: COLOR.agent }} />
      <div style={{ position: "absolute", left: cx + 12, top: AXIS.y - 262, fontFamily: FONT.sans, fontSize: 26, color: COLOR.agent, fontWeight: 600 }}>
        answer
        <br />
        {data.relative.answer.toFixed(3)} s
      </div>
    </div>
  );
};

const Totals: React.FC = () => {
  const p = useBeat(SCENE, 10);
  const turns = useBeat(SCENE, 11);
  const t = data.totals;
  const rows: [string, string, number][] = [
    ["output_tokens", String(t.output_tokens), p],
    ["input_tokens", String(t.input_tokens), p],
    ["cache_read_input_tokens", String(t.cache_read_input_tokens), p],
    ["cache_creation_input_tokens", String(t.cache_creation_input_tokens), p],
    ["num_turns", String(t.num_turns), turns],
  ];
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, top: 210, width: 680 }}>
      <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "16px 24px" }}>
        <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 8 }}>summary.json · result.usage</div>
        {rows.map(([k, v, o]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.45, opacity: o, background: k === "num_turns" && turns > 0 ? tint(COLOR.agent) : k === "output_tokens" ? tint(COLOR.agent, 0.1) : "transparent" }}>
            <span>{k}</span>
            <span style={{ fontWeight: 600 }}>{v}</span>
          </div>
        ))}
      </div>
    </Rise>
  );
};

export const TheTimeline: React.FC = () => {
  const args = useBeat(SCENE, 1);
  const argsOut = useBeat(SCENE, 10);
  const record5 = useBetween(SCENE, 2, 5);
  const record6 = useBetween(SCENE, 5, 6);
  const record8 = useBetween(SCENE, 6, 8);
  const answer = useBeat(SCENE, 8);
  const quote = useBeat(SCENE, 9);
  const mismatch = useBeat(SCENE, 4) > 0;
  const panelIn = useBeat(SCENE, 2);
  const answerRecord = data.answer.body.changes[0];
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>One submit on the clock</Title>

      <Rise p={args * (1 - argsOut)} style={{ position: "absolute", left: 96, top: 210 }}>
        <JsonPanel
          label="widget_await arguments, request id 6"
          value={data.awaitRequest.arguments}
          lit={mismatch ? ["actions"] : ["since"]}
          concept={mismatch ? "fault" : "log"}
          fontSize={30}
        />
      </Rise>

      <Axis />
      <HeldBand />
      {[4, 5, 6, 7, 8].map((seq) => (
        <RecordMark key={seq} seq={seq} mismatch={seq === 5 && mismatch} />
      ))}
      <Gap from={at(6)} to={at(7)} text={`${Math.round((at(7) - at(6)) * 1000)} ms`} beat={6} y={AXIS.y + 104} concept="log" />
      <Gap from={at(8)} to={data.relative.answer} text={`${data.submitToAnswerMs} ms`} beat={7} y={AXIS.y + 150} concept="agent" />
      <AnswerMark />

      <div style={{ position: "absolute", left: 1290, top: 210, width: 534, opacity: panelIn }}>
        {record5 && <JsonPanel label="changes.json · record 5" value={rec(5)} lit={mismatch ? ["action"] : ["kind"]} concept={mismatch ? "fault" : "call"} />}
        {record6 && <JsonPanel label="changes.json · record 6" value={rec(6)} lit={["action"]} concept="log" />}
        {record8 && <JsonPanel label="changes.json · record 8" value={rec(8)} lit={["kind", "outcome"]} concept="call" />}
        {answer > 0 && (
          <Rise p={answer}>
            <JsonPanel
              label="tool result of request id 6"
              value={{ status: data.answer.body.status, cursor: data.answer.body.cursor, changes: [{ seq: answerRecord.seq, kind: answerRecord.kind, by: answerRecord.by, action: answerRecord.action, outcome: answerRecord.outcome, rev: answerRecord.rev }] }}
              lit={["status", "outcome"]}
              concept="call"
              fontSize={30}
            />
          </Rise>
        )}
      </div>

      <Totals />

      <Rise p={quote} style={{ position: "absolute", left: 96, right: 96, top: 935, fontSize: 30, color: COLOR.agent, fontStyle: "italic" }}>
        “{data.lastText.split("\n")[0].replace(/\*\*|`/g, "")}”
      </Rise>
      <SourceTag>runs/claude-2026-12-03T17-46-30-002Z · timing.json, changes.json, summary.json · second zero = widget_await request</SourceTag>
    </Ground>
  );
};
