// Scene second_wait (script.md): the second Haiku wait on a clock, from its request to its answer. Values from data.json.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Label, Ticket } from "../components/Pieces";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat } from "../timing";

const SCENE = "second_wait";

const HAIKU = data.runs.findIndex((r) => r.model.includes("haiku"));
const run = data.runs[HAIKU];
const req = run.awaitRequests[1];
const ans = run.awaitAnswers[1];
const rec = (seq: number) => run.records.find((r) => r.seq === seq)!;
// Second zero = the request of the second wait.
const t = (at: number) => (at - req.at) / 1000;

const AXIS = { left: 96, right: 1700, y: 700, seconds: 1 };
const x = (s: number) => AXIS.left + (s / AXIS.seconds) * (AXIS.right - AXIS.left);
const LEVEL = 74;

/** The request arguments on one line, with lit fields. */
const ArgsLine: React.FC<{ lit: string[]; concept: Concept }> = ({ lit, concept }) => {
  const entries = Object.entries(req.arguments);
  return (
    <div style={{ fontFamily: FONT.mono, fontSize: 30, whiteSpace: "pre" }}>
      {"{"}
      {entries.map(([k, v], i) => {
        const on = lit.includes(k);
        return (
          <span key={k} style={{ background: on ? tint(COLOR[concept]) : "transparent", boxShadow: on ? `inset 0 -3px 0 ${COLOR[concept]}` : "none" }}>
            {`"${k}": ${JSON.stringify(v)}`}
            {i < entries.length - 1 ? ", " : ""}
          </span>
        );
      })}
      {"}"}
    </div>
  );
};

const RecordMark: React.FC<{ seq: number; level: number; p: number }> = ({ seq, level, p }) => {
  const r = rec(seq);
  const concept: Concept = r.kind === "call" ? "call" : "log";
  const cx = x(t(r.at));
  const top = AXIS.y - level * LEVEL;
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: cx - 1, top: top + 30, width: 2, height: AXIS.y - top - 30, background: COLOR[concept] }} />
      <div style={{ position: "absolute", left: cx - 9, top: AXIS.y - 9, width: 18, height: 18, borderRadius: 9, background: COLOR[concept] }} />
      <div style={{ position: "absolute", right: 1920 - cx - 2, top, transform: `translateY(${(1 - p) * -30}px)` }}>
        <Ticket record={r} />
      </div>
    </div>
  );
};

const Gap: React.FC<{ from: number; to: number; text: string; p: number; y: number; concept: Concept }> = ({ from, to, text, p, y, concept }) => (
  <div style={{ opacity: p }}>
    <div style={{ position: "absolute", left: x(from), top: y, width: Math.max(x(to) - x(from), 3), height: 12, borderLeft: `3px solid ${COLOR[concept]}`, borderRight: `3px solid ${COLOR[concept]}`, borderBottom: `3px solid ${COLOR[concept]}` }} />
    <div style={{ position: "absolute", right: 1920 - x(from) + 14, top: y - 12, fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR[concept] }}>{text}</div>
  </div>
);

export const SecondWait: React.FC = () => {
  const reqIn = useBeat(SCENE, 0);
  const noKind = useBeat(SCENE, 1) > 0;
  const r6 = useBeat(SCENE, 2);
  const old = useBeat(SCENE, 4);
  const held = useBeat(SCENE, 5);
  const r8 = useBeat(SCENE, 6);
  const result = useBeat(SCENE, 7);
  const answer = useBeat(SCENE, 8);
  const all = useBeat(SCENE, 9);
  const s6 = t(rec(6).at);
  const s8 = t(rec(8).at);
  const sAns = t(ans.at);
  // The band of the held wait: to record 6, then on to record 8 on the fixed branch, then to the answer.
  const endS = 0.02 + r6 * (s6 - 0.02) + held * (s8 - s6) + answer * (sAns - s8);
  const ms68 = rec(8).at - rec(6).at;
  const ms8a = ans.at - rec(8).at;
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" awaited />
      <Title>The second Haiku wait</Title>

      <Rise p={reqIn * (1 - all)} style={{ position: "absolute", left: 96, right: 96, top: 215 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "12px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>{`widget_await arguments · request id ${req.id} · second zero`}</div>
          <ArgsLine lit={noKind ? ["actions"] : []} concept="mcp" />
          <div style={{ fontFamily: FONT.mono, fontSize: 30, color: COLOR.fault, opacity: noKind ? 1 : 0, marginTop: 4 }}>no "kinds"</div>
        </div>
      </Rise>

      {/* Axis and ticks. */}
      <div style={{ opacity: reqIn }}>
        <div style={{ position: "absolute", left: AXIS.left, top: AXIS.y - 1, width: AXIS.right - AXIS.left, height: 2, background: COLOR.ink }} />
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => (
          <div key={s} style={{ position: "absolute", left: x(s) - 80, width: 160, top: AXIS.y + 14, textAlign: "center", fontFamily: FONT.mono, fontSize: 26, color: COLOR.muted }}>{`${Math.round(s * 1000)} ms`}</div>
        ))}
      </div>

      {/* The held wait band. */}
      <div style={{ opacity: reqIn }}>
        <div style={{ position: "absolute", left: AXIS.left, top: AXIS.y + 56, width: x(endS) - AXIS.left, height: 30, background: tint(COLOR.mcp, 0.25), borderLeft: `3px solid ${COLOR.mcp}` }} />
        <div style={{ position: "absolute", left: AXIS.left + 12, top: AXIS.y + 56, fontFamily: FONT.mono, fontSize: 24, lineHeight: "30px", color: COLOR.mcp }}>widget_await held</div>
      </div>

      <RecordMark seq={6} level={2} p={r6} />
      <RecordMark seq={7} level={3} p={r8} />
      <RecordMark seq={8} level={1} p={r8} />

      {/* The old wake: where the first commit would end the wait. */}
      <div style={{ opacity: old }}>
        <div style={{ position: "absolute", left: x(s6) - 2, top: AXIS.y - 300, width: 4, height: 400, background: COLOR.fault }} />
        <div style={{ position: "absolute", left: x(s6) + 14, top: AXIS.y - 300, display: "flex", gap: 12, alignItems: "center" }}>
          <span style={{ fontSize: 30, fontWeight: 600, color: COLOR.fault }}>old code ends here</span>
          <Label kind="inferred" />
        </div>
      </div>

      <Gap from={s6} to={s8} text={`${ms68} ms`} p={r8} y={AXIS.y + 104} concept="log" />
      <Gap from={s8} to={sAns} text={`${ms8a} ms`} p={answer} y={AXIS.y + 150} concept="agent" />
      <div style={{ opacity: answer }}>
        <div style={{ position: "absolute", left: x(sAns) - 1, top: AXIS.y - 20, width: 3, height: 210, background: COLOR.agent }} />
        <div style={{ position: "absolute", left: x(sAns) + 12, top: AXIS.y - 60, fontSize: 26, fontWeight: 600, color: COLOR.agent }}>answer</div>
      </div>

      {/* The result of the second wait. */}
      <Rise p={result} style={{ position: "absolute", left: 96, top: 850, width: 1400 }}>
        <div style={{ fontSize: 24, color: COLOR.muted }}>{`tool result of request id ${ans.id}`}</div>
        <div style={{ fontFamily: FONT.mono, fontSize: 30, marginBottom: 6 }}>
          <span style={{ color: COLOR.muted }}>status </span>
          {ans.body.status}
          <span style={{ color: COLOR.muted }}> cursor </span>
          {ans.body.cursor}
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          {ans.body.changes.map((c) => (
            <Ticket key={c.seq} record={c} />
          ))}
        </div>
      </Rise>

      {/* submitToAnswerMs of each run. */}
      <Rise p={all} style={{ position: "absolute", left: 96, top: 215, width: 640 }}>
        <div style={{ background: COLOR.panel, border: `3px solid ${COLOR.agent}`, borderRadius: 10, padding: "10px 20px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted }}>timing.json · submitToAnswerMs</div>
          {data.runs.map((r) => (
            <div key={r.run} style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.35 }}>
              <span>{r.model}</span>
              <span style={{ fontWeight: 600, color: COLOR.agent }}>{r.submitToAnswerMs}</span>
            </div>
          ))}
        </div>
      </Rise>

      <SourceTag>{`runs/${run.run} · timing.json, changes.json · second zero = widget_await request id ${req.id}`}</SourceTag>
    </Ground>
  );
};
