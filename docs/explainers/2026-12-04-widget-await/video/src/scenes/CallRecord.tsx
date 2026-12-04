// Scene call_record (script.md): the submit handler writes two times; records 6, 7, 8 land; the call record and its outcome.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Label, Ticket } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "call_record";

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

/** Lines [from, to) of an excerpt, wrapped; `map[i]` gives the wrapped indexes of excerpt line from + i. */
const slice = (ex: Excerpt, from: number, to: number, max: number, strip = true) => {
  const lines: string[] = [];
  const map: number[][] = [];
  ex.lines.slice(from, to).forEach((l) => {
    const w = wrapLine(strip ? l.replace(/^ {2}/, "") : l, max);
    map.push(w.map((_, k) => lines.length + k));
    lines.push(...w);
  });
  return { ex: { ...ex, line: ex.line + from, lines }, map };
};

const SUBMIT = slice(data.code.reviewActions, 9, 16, 50);
const S_KIND = 1;
const S_WRITE1 = 4;
const S_WRITE2 = 6;
const CALL = slice(data.code.callRecord, 0, 4, 52, false);
const OUTCOME = slice(data.code.widgetChange, 9, 11, 56);

const rec = (seq: number) => data.records.find((r) => r.seq === seq)!;
const ARGS = data.awaitRequest.arguments;

const Landed: React.FC<{ seq: number; p: number; top: number; lit: boolean; wake?: boolean }> = ({ seq, p, top, lit, wake = false }) => {
  const r = rec(seq);
  return (
    <Rise p={p} style={{ position: "absolute", left: 1170, top }}>
      <Ticket record={r} showBy style={{ background: wake ? tint(COLOR.fault, 0.18) : lit ? tint(r.kind === "call" ? COLOR.call : COLOR.log) : COLOR.panel }} />
      <div style={{ fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted, marginTop: 4 }}>
        rev {r.rev} · at {r.at}
        {"outcome" in r ? ` · outcome ${String(r.outcome)}` : ""}
      </div>
    </Rise>
  );
};

export const CallRecord: React.FC = () => {
  const code = useBeat(SCENE, 1);
  const two = usePhrase(SCENE, "two state records", 2);
  const half = useBetween(SCENE, 3, 4);
  const halfNote = useBeat(SCENE, 3);
  const fail = useBeat(SCENE, 4);
  const stays = useBeat(SCENE, 5);
  const call8 = useBeat(SCENE, 6);
  const mutation = useBetween(SCENE, 7, 8);
  const phase2 = useBeat(SCENE, 8);
  const outcome = useBeat(SCENE, 9);
  const real = useBetween(SCENE, 10, 12);
  const waits = useBeat(SCENE, 12);
  const writes = useBetween(SCENE, 2, 3);

  const submitLit = mutation ? [...SUBMIT.map[S_KIND]] : half ? SUBMIT.map[S_WRITE1] : writes ? [...SUBMIT.map[S_WRITE1], ...SUBMIT.map[S_WRITE2]] : [];

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>The call record: a call has ended</Title>

      {/* The submit handler of the review widget, then the code of the call record. */}
      <Rise p={code * (1 - phase2)} style={{ position: "absolute", left: 96, top: 210, width: 1030 }}>
        <CodePanel excerpt={SUBMIT.ex} lit={submitLit} concept={mutation ? "call" : "log"} label={`review widget · ${SUBMIT.ex.file} · line ${SUBMIT.ex.line}`} />
      </Rise>
      <Rise p={phase2} style={{ position: "absolute", left: 96, top: 210, width: 1030 }}>
        <CodePanel excerpt={CALL.ex} lit={CALL.map[3]} concept="call" label={`${CALL.ex.file} @ ${CALL.ex.commit} · line ${CALL.ex.line}`} />
      </Rise>
      <Rise p={outcome} style={{ position: "absolute", left: 96, top: 740, width: 1030 }}>
        <CodePanel excerpt={OUTCOME.ex} lit={OUTCOME.map[1]} concept="call" label={`interface WidgetChange · line ${OUTCOME.ex.line}`} />
      </Rise>

      {/* Records 6, 7, 8 of the first run land as the voice names them. */}
      <Landed seq={6} p={two} top={220} lit={real} wake={half} />
      <Landed seq={7} p={two} top={320} lit={real} />
      <Landed seq={8} p={call8} top={420} lit={real} />
      <Rise p={halfNote * (1 - call8)} style={{ position: "absolute", left: 1170, top: 520, width: 654, fontSize: 30, color: COLOR.fault }}>
        a wake at record 6: the review is half complete
      </Rise>

      {/* A submit that writes and then fails: an illustration. */}
      <Rise p={fail * (1 - phase2)} style={{ position: "absolute", left: 1170, top: 620, width: 654 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10 }}>
          <span style={{ fontSize: 30 }}>a submit that writes, then fails</span>
          <Label kind="illustrative" />
        </div>
        <div style={{ opacity: stays }}>
          <Ticket record={{ seq: 9, kind: "state", action: "submit" }} />
          <div style={{ fontSize: 30, color: COLOR.fault, marginTop: 8 }}>the state record stays in the log</div>
        </div>
      </Rise>

      <Rise p={waits} style={{ position: "absolute", left: 1170, top: 620, width: 654 }}>
        <CodePanel
          excerpt={{ file: "", commit: "", line: 0, lines: [`"kinds": ${JSON.stringify(ARGS.kinds)},`, `"actions": ${JSON.stringify(ARGS.actions)}`] }}
          lit={[0]}
          concept="call"
          label={`first run · widget_await request id ${data.awaitRequest.id}`}
        />
      </Rise>

      <SourceTag p={code}>spikes/widget-await/widget/src/index.ts · run/changes.json · widgets/src/index.ts @ 03bdb67d2d · run/agent-mcp.jsonl</SourceTag>
    </Ground>
  );
};
