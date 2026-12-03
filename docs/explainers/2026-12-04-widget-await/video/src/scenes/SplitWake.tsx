// Scene split_wake (script.md): records 6, 7, 8 of the first run on a time line; the first commit wakes at record 6 (inferred).
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { JsonPanel } from "../components/Json";
import { Outline } from "../components/Outline";
import { Label, Ticket } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "split_wake";

const rec = (seq: number) => data.records.find((r) => r.seq === seq)!;
const R6 = rec(6);
const R7 = rec(7);
const R8 = rec(8);
const GAP_MS = R7.at - R6.at;

const AXIS = { left: 150, right: 1150, y: 770, from: R6.at - 150, to: R7.at + 60 };
const x = (at: number) => AXIS.left + ((at - AXIS.from) / (AXIS.to - AXIS.from)) * (AXIS.right - AXIS.left);

const plain = (md: string) => md.replace(/\*\*|`/g, "");
const FINDING = plain(data.spec.review[0][0]);
const HAIKU = data.runs[1];
const HAIKU_WAIT = HAIKU.awaitRequests[1];

const Mark: React.FC<{ at: number; p: number; color: string }> = ({ at, p, color }) => (
  <div style={{ opacity: p }}>
    <div style={{ position: "absolute", left: x(at) - 9, top: AXIS.y - 9, width: 18, height: 18, borderRadius: 9, background: color }} />
  </div>
);

export const SplitWake: React.FC = () => {
  const finding = useBeat(SCENE, 0);
  const middle = useBeat(SCENE, 1);
  const axis = useBeat(SCENE, 2);
  const r6 = useBeat(SCENE, 3);
  const r7 = useBeat(SCENE, 4);
  const r8 = usePhrase(SCENE, "record eight is the call record", 4);
  const gap = useBeat(SCENE, 5);
  const code = useBeat(SCENE, 6);
  const wait = useBeat(SCENE, 7);
  const ours = useBeat(SCENE, 8);
  const wake = useBeat(SCENE, 9);
  const half = useBeat(SCENE, 10);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>Finding: a split wake</Title>

      <Rise p={finding} style={{ position: "absolute", left: 96, top: 214, fontSize: 30, width: 1100 }}>
        review finding · <span style={{ fontFamily: FONT.mono, color: COLOR.fault }}>{FINDING}</span>
      </Rise>
      <Rise p={middle} style={{ position: "absolute", left: 96, top: 300, fontSize: 30, width: 1100, color: COLOR.muted }}>
        a held wait with no kinds filter, during one submit call
      </Rise>

      {/* The time line of the submit of the first run. */}
      <div style={{ opacity: axis }}>
        <div style={{ position: "absolute", left: AXIS.left, top: AXIS.y - 1, width: AXIS.right - AXIS.left, height: 2, background: COLOR.ink }} />
        <div style={{ position: "absolute", left: 96, top: 380, fontSize: 26, color: COLOR.muted }}>first run · run/changes.json · the submit</div>
      </div>
      <Mark at={R6.at} p={r6} color={COLOR.log} />
      <Mark at={R7.at} p={r7} color={COLOR.call} />
      <Rise p={r6} style={{ position: "absolute", right: 1920 - x(R6.at) + 14, top: AXIS.y - 90 }}>
        <Ticket record={R6} />
      </Rise>
      <Rise p={r6} style={{ position: "absolute", right: 1920 - x(R6.at) - 40, top: AXIS.y + 18, fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted }}>
        at {R6.at} · rev {R6.rev}
      </Rise>
      <Rise p={r7} style={{ position: "absolute", left: x(R7.at) - 20, top: AXIS.y - 90 }}>
        <Ticket record={R7} />
      </Rise>
      <Rise p={r8} style={{ position: "absolute", left: x(R7.at) - 20, top: AXIS.y - 160 }}>
        <Ticket record={R8} />
      </Rise>
      <Rise p={r7} style={{ position: "absolute", left: x(R7.at) - 20, top: AXIS.y + 18, fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted }}>
        at {R7.at} · rev {R7.rev}
      </Rise>
      <div style={{ opacity: gap }}>
        <div style={{ position: "absolute", left: x(R6.at), top: AXIS.y + 56, width: x(R7.at) - x(R6.at), height: 14, borderLeft: `3px solid ${COLOR.log}`, borderRight: `3px solid ${COLOR.log}`, borderBottom: `3px solid ${COLOR.log}` }} />
        <div style={{ position: "absolute", left: x(R6.at), top: AXIS.y + 76, width: x(R7.at) - x(R6.at), textAlign: "center", fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR.log }}>{GAP_MS} ms</div>
      </div>

      {/* The wake of the first commit at record 6: the old code applied to the real records. */}
      <div style={{ opacity: wake }}>
        <div style={{ position: "absolute", left: x(R6.at) - 2, top: 480, width: 4, height: AXIS.y - 480, background: COLOR.fault }} />
        <div style={{ position: "absolute", left: x(R6.at) + 14, top: 470, display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontSize: 30, fontWeight: 600, color: COLOR.fault }}>first commit wakes here</span>
          <Label kind="inferred" />
        </div>
      </div>
      <Rise p={half} style={{ position: "absolute", left: x(R6.at) + 14, top: 524, fontSize: 30, width: 560 }}>
        rev {R6.rev}: the choice is in, the review is not complete
      </Rise>

      <Rise p={code} style={{ position: "absolute", left: 96, top: 900 }}>
        <CodePanel excerpt={data.code.oldAwaitListen} lit={[0]} concept="fault" label={`first commit · ${data.code.oldAwaitListen.file} @ ${data.code.oldAwaitListen.commit} · line ${data.code.oldAwaitListen.line}`} style={{ padding: "8px 22px" }} />
      </Rise>

      <Rise p={wait} style={{ position: "absolute", left: 1250, top: 214, width: 574 }}>
        <JsonPanel label={`a wait for submit, no kinds filter`} value={HAIKU_WAIT.arguments} lit={["actions"]} concept="mcp" />
        <div style={{ opacity: ours, fontSize: 26, color: COLOR.muted, marginTop: 8 }}>
          second run ({HAIKU.model}) · request id {HAIKU_WAIT.id}
        </div>
      </Rise>

      <SourceTag p={finding}>run/changes.json · haiku/agent-mcp.jsonl · mcp/src/index.ts @ 7b3ceabfa4 · docs/specs/widget-turn-delivery.md</SourceTag>
    </Ground>
  );
};
