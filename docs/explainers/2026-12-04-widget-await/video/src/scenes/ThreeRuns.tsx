// Scene three_runs (script.md): the tool calls of the three runs side by side, the first Haiku wait, and each answer.
import React from "react";
import { Audio, interpolate, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween } from "../timing";

const SCENE = "three_runs";

type Call = { name: string; input: Record<string, unknown> };
const RUNS = data.runs;
const HAIKU = RUNS.findIndex((r) => r.model.includes("haiku"));
// Columns in the order of the voice: first run, the other Sonnet run, then Haiku.
const ORDER = [0, ...RUNS.map((_, i) => i).filter((i) => i !== 0 && i !== HAIKU), HAIKU];
const COL_W = 540;
const COL_GAP = 54;
const colX = (k: number) => 96 + k * (COL_W + COL_GAP);

/** The rows of a column. The Haiku column gets an empty slot where the others have widget_guide. */
const rowsOf = (run: number): (Call | null)[] => {
  const calls = RUNS[run].toolCalls as Call[];
  if (calls.some((c) => c.name === "widget_guide")) return calls;
  return [calls[0], null, ...calls.slice(1)];
};

const fmt = (v: unknown) => (Array.isArray(v) ? v.join(", ") : String(v));

const CallRow: React.FC<{ call: Call | null; lit: boolean; awaitIndex: number; litAwait: number | null; missingOn: boolean }> = ({ call, lit, awaitIndex, litAwait, missingOn }) => {
  if (call === null) {
    return (
      <div style={{ height: 44, margin: "4px 0", border: `3px dashed ${missingOn ? COLOR.fault : COLOR.rule}`, borderRadius: 6, fontFamily: FONT.mono, fontSize: 26, color: COLOR.fault, lineHeight: "38px", paddingLeft: 12, opacity: missingOn ? 1 : 0.5 }}>
        {missingOn ? "no widget_guide" : ""}
      </div>
    );
  }
  const isAwait = call.name === "widget_await";
  const on = isAwait && litAwait === awaitIndex;
  return (
    <div style={{ margin: "4px 0", background: on || lit ? tint(COLOR.mcp, 0.14) : "transparent", boxShadow: on || lit ? `inset 3px 0 0 ${COLOR.mcp}` : "none", paddingLeft: 8 }}>
      <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: "44px", fontWeight: 600, color: COLOR.agent }}>{call.name}</div>
      {isAwait &&
        Object.entries(call.input).map(([k, v]) => (
          <div key={k} style={{ display: "flex", fontFamily: FONT.mono, fontSize: 30, lineHeight: "40px", paddingLeft: 20 }}>
            <span style={{ width: 200, flex: "0 0 200px", color: COLOR.muted }}>{k === "timeoutMs" ? "timeout" : k}</span>
            <span style={{ fontWeight: k === "kinds" || k === "actions" ? 600 : 400 }}>{fmt(v)}</span>
          </div>
        ))}
    </div>
  );
};

const Column: React.FC<{ run: number; k: number; x: number; opacity: number; litGuide: boolean; litAwait: number | null; missingOn: boolean; p: number }> = ({ run, k, x, opacity, litGuide, litAwait, missingOn, p }) => {
  const r = RUNS[run];
  let awaitCount = -1;
  return (
    <div style={{ opacity }}>
    <Rise p={p} style={{ position: "absolute", left: x, top: 214, width: COL_W }}>
      <div style={{ fontSize: 24, color: COLOR.muted }}>{`${run === 0 ? "first run" : run === 1 ? "Haiku run" : "Sonnet again"} · ${r.run.replace("claude-", "")}`}</div>
      <div style={{ fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR.agent, borderBottom: `2px solid ${COLOR.ink}`, paddingBottom: 6, marginBottom: 6 }}>{r.model}</div>
      {rowsOf(run).map((c, i) => {
        if (c?.name === "widget_await") awaitCount += 1;
        return <CallRow key={i} call={c} lit={litGuide && (c?.name === "widget_guide" || (c?.name === "widget_await" && run !== HAIKU))} awaitIndex={awaitCount} litAwait={litAwait} missingOn={missingOn} />;
      })}
    </Rise>
    </div>
  );
};

/** One record of a wait result, as JSON without `at` and `slug`. */
const RecordJson: React.FC<{ rec: Record<string, unknown> }> = ({ rec }) => {
  const { seq, kind, by, action, outcome, rev } = rec;
  const head = `{"seq": ${seq}, "kind": "${kind}", "by": "${by}",`;
  const tail = `  "action": "${action}"${outcome ? `, "outcome": "${outcome}"` : ""}, "rev": ${rev}}`;
  return (
    <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre", marginLeft: 36, color: kind === "call" ? COLOR.call : COLOR.log }}>
      <div>{head}</div>
      <div>{tail}</div>
    </div>
  );
};

const HaikuWait: React.FC = () => {
  const p = useBeat(SCENE, 11);
  const text = useBeat(SCENE, 12);
  const body = RUNS[HAIKU].awaitAnswers[0].body;
  const line = (t: string) => <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>{t}</div>;
  return (
    <div style={{ position: "absolute", left: 96 + COL_W + 60, right: 96, top: 214 }}>
      <Rise p={p}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>result of the first Haiku wait · timing.json awaitAnswers[0] · at and slug left out</div>
          {line("{")}
          {line(`  "status": "${body.status}",`)}
          {line(`  "cursor": "${body.cursor}",`)}
          {line(`  "changes": [`)}
          {body.changes.map((c) => (
            <RecordJson key={c.seq} rec={c} />
          ))}
          {line("  ]")}
          {line("}")}
        </div>
      </Rise>
      <Rise p={text} style={{ marginTop: 26 }}>
        <div style={{ fontSize: 24, color: COLOR.muted }}>Haiku, text after that wait · claude-stream.jsonl</div>
        <div style={{ fontSize: 34, fontStyle: "italic", color: COLOR.agent }}>“{RUNS[HAIKU].texts[0]}”</div>
      </Rise>
    </div>
  );
};

const choiceOf = (t: string) => t.match(/choice \*\*[`"]?(\w+)/)?.[1] ?? "?";

export const ThreeRuns: React.FC = () => {
  const cols = useBeat(SCENE, 4);
  const sonnetGuide = useBetween(SCENE, 6, 7);
  const missing = useBeat(SCENE, 7) > 0;
  const firstWait = useBetween(SCENE, 8, 13);
  const secondWait = useBeat(SCENE, 13) > 0;
  const focus = useBeat(SCENE, 10);
  const back = useBeat(SCENE, 14);
  const haikuFocus = focus * (1 - back);
  const answers = useBeat(SCENE, 14, 10);
  const same = useBeat(SCENE, 1);
  const models = useBeat(SCENE, 2);
  const haikuModel = useBeat(SCENE, 3);
  const litAwait = firstWait ? 0 : secondWait ? 1 : null;
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" awaited />
      <Title>Three runs</Title>

      {/* Before the columns: the same prompt, script, and limits; the models of the two new runs. */}
      <Rise p={same * (1 - cols)} style={{ position: "absolute", left: 96, right: 96, top: 260 }}>
        <div style={{ fontSize: 34 }}>The same prompt, person script, and flags. Two more runs:</div>
        <div style={{ display: "flex", gap: 40, marginTop: 30 }}>
          {ORDER.slice(1).map((run, k) => (
            <div key={run} style={{ opacity: k === 0 ? models : haikuModel, fontFamily: FONT.mono, fontSize: 34, fontWeight: 600, color: COLOR.agent, border: `3px solid ${COLOR.agent}`, borderRadius: 10, padding: "12px 22px" }}>
              {RUNS[run].model}
            </div>
          ))}
        </div>
        <div style={{ fontFamily: FONT.mono, fontSize: 26, color: COLOR.muted, marginTop: 24 }}>{`${data.command.match(/--model=\S+/)![0]} ${data.command.match(/--max-turns=\S+/)![0]} ${data.command.match(/--max-budget-usd=\S+/)![0]} · command.txt of the first run`}</div>
      </Rise>

      {ORDER.map((run, k) => {
        const isHaiku = run === HAIKU;
        const x = isHaiku ? interpolate(haikuFocus, [0, 1], [colX(k), 96]) : colX(k);
        return <Column key={run} run={run} k={k} x={x} p={cols} opacity={isHaiku ? 1 : 1 - haikuFocus} litGuide={sonnetGuide} litAwait={isHaiku ? litAwait : null} missingOn={isHaiku && missing} />;
      })}

      {haikuFocus > 0 && (
        <div style={{ opacity: haikuFocus }}>
          <HaikuWait />
        </div>
      )}

      <div style={{ position: "absolute", left: 0, top: 930, width: 1920, opacity: answers }}>
        {ORDER.map((run, k) => {
          const text = RUNS[run].texts[RUNS[run].texts.length - 1];
          return (
            <div key={run} style={{ position: "absolute", left: colX(k), width: COL_W, display: "flex", gap: 14, alignItems: "baseline" }}>
              <span style={{ fontSize: 26, color: COLOR.muted }}>answer</span>
              <span style={{ fontFamily: FONT.mono, fontSize: 40, fontWeight: 600, color: COLOR.call, background: tint(COLOR.call), padding: "0 12px" }}>{choiceOf(text)}</span>
            </div>
          );
        })}
      </div>

      <SourceTag>runs/ run, haiku, sonnet2 · summary.json toolCalls, timing.json awaitAnswers, claude-stream.jsonl</SourceTag>
    </Ground>
  );
};
