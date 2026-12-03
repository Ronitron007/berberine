// Scene the_fix (script.md): the rule "no wake in the middle of a call", openWork, then the same submit with one result of three records.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Label, Ticket } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "the_fix";

type Excerpt = { file: string; commit: string; line: number; lines: string[] };

/** Split a code line at its last space before `max`, with an indent for the rest. */
const wrapLine = (text: string, max: number): string[] => {
  const out: string[] = [];
  let rest = text;
  const pad = " ".repeat((text.match(/^\s*/)?.[0].length ?? 0) + 2);
  while (rest.length > max) {
    const cut = rest.lastIndexOf(" ", max);
    out.push(rest.slice(0, cut));
    rest = pad + rest.slice(cut + 1);
  }
  return [...out, rest];
};
const wrap = (ex: Excerpt, max: number) => {
  const lines: string[] = [];
  const map: number[][] = [];
  ex.lines.forEach((l) => {
    const w = wrapLine(l, max);
    map.push(w.map((_, k) => lines.length + k));
    lines.push(...w);
  });
  return { ex: { ...ex, lines }, map };
};

const RULE = data.spec.ruleNoSplit.replace(/^- /, "").split(". ")[0] + ".";
const OPEN = wrap(data.code.openWork, 90);
const LISTENER = wrap(data.code.listenerLine, 90);
const CHECK = wrap({ ...data.code.checkSplitWake, lines: [data.code.checkSplitWake.lines[0]] }, 90);

const rec = (seq: number) => data.records.find((r) => r.seq === seq)!;
const R6 = rec(6);
const R7 = rec(7);
const R8 = rec(8);
const AXIS = { left: 150, right: 1000, y: 600, from: R6.at - 150, to: R7.at + 60 };
const x = (at: number) => AXIS.left + ((at - AXIS.from) / (AXIS.to - AXIS.from)) * (AXIS.right - AXIS.left);

const FIRST = data.commits[data.commits.length - 1].slice(0, 10);
const HAIKU = data.runs[1];
const RESULT = HAIKU.awaitAnswers[1];

export const TheFix: React.FC = () => {
  const rule = useBeat(SCENE, 1);
  const open = useBeat(SCENE, 2);
  const holds = useBeat(SCENE, 3);
  const ends = useBeat(SCENE, 4);
  const timer = useBeat(SCENE, 5);
  const atOnce = useBeat(SCENE, 6);
  const phase2 = useBeat(SCENE, 7);
  const result = usePhrase(SCENE, "one result with all three records", 7);
  const done = useBeat(SCENE, 8);
  const mutant = useBeat(SCENE, 9);
  const litOpen = useBetween(SCENE, 2, 4);
  const litEnd = useBetween(SCENE, 4, 5);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>The fix: one rule</Title>

      <Rise p={rule} style={{ position: "absolute", left: 96, top: 214, fontSize: 34, fontWeight: 600, color: COLOR.call }}>
        {RULE}
      </Rise>

      {/* Phase 1: openWork and the listener; a timer record. */}
      <div style={{ opacity: 1 - phase2 }}>
        <Rise p={open} style={{ position: "absolute", left: 96, top: 290, width: 1728 }}>
          <CodePanel excerpt={OPEN.ex} lit={litOpen ? OPEN.map[3] : []} concept="log" label={`${OPEN.ex.file} @ ${OPEN.ex.commit} · line ${OPEN.ex.line}`} />
        </Rise>
        <Rise p={holds} style={{ position: "absolute", left: 96, top: 622, fontSize: 30 }}>
          a state record with an action name, and no call record after it → the call still runs → <b>the wait holds on</b>
        </Rise>
        <Rise p={ends} style={{ position: "absolute", left: 96, top: 684, width: 1728 }}>
          <CodePanel excerpt={LISTENER.ex} lit={litEnd ? LISTENER.map[0] : []} concept="call" label={`it ends at the call record of that widget, or at the time limit · line ${LISTENER.ex.line}`} />
        </Rise>
        <Rise p={timer} style={{ position: "absolute", left: 96, top: 858, display: "flex", alignItems: "center", gap: 18 }}>
          <Ticket record={{ seq: 9, kind: "state", by: "plugin:timer" }} showBy />
          <Label kind="illustrative" />
          <span style={{ fontSize: 30 }}>no action name: host code, such as a timer</span>
        </Rise>
        <Rise p={atOnce} style={{ position: "absolute", left: 96, top: 930, fontSize: 30 }}>
          → it ends the wait at once, unless the wait already saw a call that still runs
        </Rise>
      </div>

      {/* Phase 2: the same submit; the wake falls at record 8, with one result of three records. */}
      <div style={{ opacity: phase2 }}>
        <div style={{ position: "absolute", left: 96, top: 300, fontSize: 26, color: COLOR.muted }}>first run · run/changes.json · the submit</div>
        <div style={{ position: "absolute", left: AXIS.left, top: AXIS.y - 1, width: AXIS.right - AXIS.left, height: 2, background: COLOR.ink }} />
        {[R6, R7].map((r) => (
          <div key={r.seq} style={{ position: "absolute", left: x(r.at) - 9, top: AXIS.y - 9, width: 18, height: 18, borderRadius: 9, background: COLOR.log }} />
        ))}
        <div style={{ position: "absolute", right: 1920 - x(R6.at) + 14, top: AXIS.y - 80 }}>
          <Ticket record={R6} />
        </div>
        <div style={{ position: "absolute", right: 1920 - x(R7.at) + 14, top: AXIS.y - 80 }}>
          <Ticket record={R7} />
        </div>
        <div style={{ position: "absolute", right: 1920 - x(R8.at) + 14, top: AXIS.y - 150 }}>
          <Ticket record={R8} />
        </div>
        <div style={{ position: "absolute", left: x(R6.at) - 120, top: AXIS.y + 16, width: 240, textAlign: "center", fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted }}>holds on</div>
        <div style={{ position: "absolute", left: x(R8.at) - 2, top: AXIS.y - 220, width: 4, height: 220 + 40, background: COLOR.call }} />
        <div style={{ position: "absolute", left: x(R8.at) - 200, top: AXIS.y + 50, width: 400, textAlign: "center", fontSize: 30, fontWeight: 600, color: COLOR.call }}>wake at record {R8.seq}</div>
      </div>

      <Rise p={result} style={{ position: "absolute", left: 1090, top: 300, width: 734 }}>
        <div style={{ background: COLOR.panel, border: `3px solid ${COLOR.call}`, borderRadius: 10, padding: "14px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>second run ({HAIKU.model}) · result of request id {RESULT.id}</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>{`"status": "${RESULT.body.status}",\n"cursor": "${RESULT.body.cursor}",\n"changes": [`}</div>
          {RESULT.body.changes.map((c) => (
            <Ticket key={c.seq} record={c} style={{ margin: "4px 0 4px 36px", display: "flex", width: "fit-content", background: tint(c.kind === "call" ? COLOR.call : COLOR.log, 0.18 * done) }} />
          ))}
          <div style={{ fontFamily: FONT.mono, fontSize: 30 }}>]</div>
        </div>
      </Rise>

      <Rise p={mutant} style={{ position: "absolute", left: 96, top: 760, width: 1728 }}>
        <CodePanel excerpt={CHECK.ex} lit={CHECK.map[0]} concept="fault" label={`the new check · ${CHECK.ex.file} @ ${CHECK.ex.commit} · line ${CHECK.ex.line}`} />
        <div style={{ fontSize: 30, color: COLOR.fault, marginTop: 10 }}>on the first commit {FIRST} this check fails, so that commit acts as a mutant for it</div>
      </Rise>

      <SourceTag p={rule}>widget-turn-delivery.md · mcp/src/index.ts, tools/widgets-mcp.mjs @ 03bdb67d2d · run/changes.json · haiku/agent-mcp.jsonl</SourceTag>
    </Ground>
  );
};
