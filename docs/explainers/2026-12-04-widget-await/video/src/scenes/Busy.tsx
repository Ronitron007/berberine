// Scene busy (script.md): two calls on one queue, the second ends busy and gives no call record. Values from data.json.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "busy";

const busyLine = data.code.busyError;
const check = data.code.checkBusy;
const checkExpr = check.lines[1];
// The expected changes of the check: the strings in the last array of its line.
const expected = [...(checkExpr.match(/\[([^\]]*)\]\)\s*,?\s*$/)?.[1] ?? "").matchAll(/'([^']*)'/g)].map((m) => m[1]);
// The two calls of the check and their results: `busy?.quick === 'busy'`, `busy.slow === 'ok'`.
const result = (name: string) => checkExpr.match(new RegExp(`busy\\??\\.${name} === '([^']*)'`))?.[1] ?? "";
const CALLS = [
  { name: "slow", out: result("slow") },
  { name: "quick", out: result("quick") },
];

/** Code lines that wrap inside a panel, for long real lines. */
const WrapCode: React.FC<{ excerpt: { file: string; commit: string; line: number; lines: string[] }; lit?: number[]; concept?: Concept; label?: string; style?: React.CSSProperties }> = ({ excerpt, lit = [], concept = "host", label, style }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px", ...style }}>
    <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>{label ?? `${excerpt.file} @ ${excerpt.commit} · line ${excerpt.line}`}</div>
    {excerpt.lines.map((t, i) => (
      <div key={i} style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: lit.includes(i) ? tint(COLOR[concept]) : "transparent", boxShadow: lit.includes(i) ? `inset 3px 0 0 ${COLOR[concept]}` : "none" }}>
        {t}
      </div>
    ))}
  </div>
);

const Chip: React.FC<{ text: string; concept: Concept; dashed?: boolean; style?: React.CSSProperties }> = ({ text, concept, dashed, style }) => (
  <div style={{ display: "inline-block", fontFamily: FONT.mono, fontSize: 30, padding: "6px 16px", border: `3px ${dashed ? "dashed" : "solid"} ${COLOR[concept]}`, background: dashed ? "transparent" : tint(COLOR[concept], 0.12), borderRadius: 8, color: dashed ? COLOR[concept] : COLOR.ink, whiteSpace: "pre", ...style }}>
    {text}
  </div>
);

const Queue: React.FC = () => {
  const p = useBeat(SCENE, 2);
  const second = usePhrase(SCENE, "behind another call", 2);
  const err = useBeat(SCENE, 5);
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, top: 470, width: 860 }}>
      <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 12 }}>one widget, one queue · the calls of the check</div>
      <div style={{ border: `3px solid ${COLOR.host}`, borderRadius: 12, padding: "18px 20px", background: tint(COLOR.host, 0.06) }}>
        {CALLS.map((c, i) => (
          <div key={c.name} style={{ display: "flex", alignItems: "center", gap: 18, marginTop: i ? 14 : 0, opacity: i ? second : 1 }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 30, width: 120 }}>{c.name}</div>
            <div style={{ height: 3, width: 90, background: COLOR.muted }} />
            <Chip text={c.out} concept={c.out === "ok" ? "call" : "fault"} />
            {i === 1 && <div style={{ fontSize: 26, color: COLOR.fault, opacity: err }}>error → its caller</div>}
          </div>
        ))}
      </div>
    </Rise>
  );
};

const Feed: React.FC = () => {
  const p = useBeat(SCENE, 3);
  const missing = usePhrase(SCENE, "no call record", 3, 6);
  return (
    <Rise p={p} style={{ position: "absolute", left: 1010, top: 470, width: 814 }}>
      <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 12 }}>changes that the check expects</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
        {expected.map((e) => (
          <Chip key={e} text={JSON.stringify(e)} concept={e.startsWith("call") ? "call" : "log"} />
        ))}
        <Chip text="no call record for quick" concept="fault" dashed style={{ opacity: missing }} />
      </div>
    </Rise>
  );
};

export const Busy: React.FC = () => {
  const code = useBeat(SCENE, 1);
  const checkIn = useBeat(SCENE, 3);
  const ruleIn = useBeat(SCENE, 6);
  const ruleLit = useBeat(SCENE, 7);
  const rule = data.spec.ruleNeverRuns.replace(/^-\s*/, "").replace(/`/g, "");
  const [first, ...rest] = rule.split(/(?<=\.)\s+/);
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>A call that ends busy</Title>

      <Rise p={code} style={{ position: "absolute", left: 96, right: 96, top: 220 }}>
        <WrapCode excerpt={busyLine} lit={[0]} concept="fault" />
      </Rise>

      <Queue />
      <Feed />

      <Rise p={checkIn * (1 - ruleIn)} style={{ position: "absolute", left: 96, right: 96, top: 780 }}>
        <WrapCode excerpt={{ ...check, lines: [checkExpr.trim()] }} label={`${check.file} @ ${check.commit} · line ${check.line + 1}`} lit={[0]} concept="call" />
      </Rise>

      <Rise p={ruleIn} style={{ position: "absolute", left: 96, right: 96, top: 790 }}>
        <div style={{ background: COLOR.panel, border: `3px solid ${COLOR.call}`, borderRadius: 12, padding: "16px 24px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>spec turn_delivery · the rule that we added</div>
          <div style={{ fontSize: 34, lineHeight: 1.3 }}>
            <span style={{ fontWeight: 600, background: ruleLit > 0 ? tint(COLOR.call) : "transparent" }}>{first}</span> <span style={{ color: COLOR.muted }}>{rest.join(" ")}</span>
          </div>
        </div>
      </Rise>

      <SourceTag>deepwidgets/widgets/src/index.ts, tools/widgets-runtime.mjs @ 03bdb67d2d · docs/specs/widget-turn-delivery.md</SourceTag>
    </Ground>
  );
};
