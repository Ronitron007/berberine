// Scene reset (script.md): the reset test of changes() with its two cases lit in turn, then the reset result.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "reset";

type Excerpt = { file: string; commit: string; line: number; lines: string[] };

/** Lines 3 to 8 of changes(), with the long reset test split at its `||`, so it fits at 30 px. */
const CHANGES: Excerpt = (() => {
  const src = data.code.changes;
  const test = src.lines[6];
  const [p0, p1, p2, p3] = test.split(" || ");
  const lines = [...src.lines.slice(3, 6), p0, `      || ${p1} || ${p2}`, `      || ${p3}`, ...src.lines.slice(7, 9)];
  return { ...src, line: src.line + 3, lines };
})();
const L_EPOCH = 3;
const L_OLD = 5;
const L_RESET = 6;

/** Split a code line at its last space before `max`, with an indent for the rest. */
const wrap = (text: string, max: number): string[] => {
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

const SIZE: Excerpt = { ...data.code.changeLogSize, lines: data.code.changeLogSize.lines };
const SHIFT: Excerpt = { ...data.code.logChange, line: data.code.logChange.line + 4, lines: wrap(data.code.logChange.lines[4].trim(), 34) };
const RESET_LINE: Excerpt = { ...data.code.awaitLoop, line: data.code.awaitLoop.line + 1, lines: wrap(data.code.awaitLoop.lines[1], 44) };

const FIRST_CURSOR = data.runs[0].awaitRequests[0].arguments.since;
const SECOND_EPOCH = data.runs[1].awaitRequests[0].arguments.since.split(":")[0];
const NEXT_STEP = data.tools.widget_await.description.slice(data.tools.widget_await.description.indexOf("reset:"));

const Card: React.FC<{ title: string; on: boolean; children: React.ReactNode }> = ({ title, on, children }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${on ? COLOR.log : COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
    <div style={{ fontSize: 26, color: on ? COLOR.log : COLOR.muted, fontWeight: 600, marginBottom: 8 }}>{title}</div>
    {children}
  </div>
);

const Mono: React.FC<{ children: React.ReactNode; color?: string; bg?: string }> = ({ children, color = COLOR.ink, bg = "transparent" }) => (
  <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre", color, background: bg }}>{children}</div>
);

export const Reset: React.FC = () => {
  const code = useBeat(SCENE, 0);
  const givesA = useBetween(SCENE, 1, 2);
  const givesB = useBetween(SCENE, 7, 99);
  const gives = givesA || givesB;
  const caseEpoch = useBetween(SCENE, 3, 5);
  const caseOld = useBetween(SCENE, 5, 7);
  const epochCard = useBeat(SCENE, 3);
  const memory = usePhrase(SCENE, "lives only in memory", 4);
  const oldCard = useBeat(SCENE, 5);
  const shift = usePhrase(SCENE, "fall off the end", 6);
  const result = useBeat(SCENE, 7);
  const next = useBeat(SCENE, 8);

  const lit = caseEpoch ? [L_EPOCH] : caseOld ? [L_OLD] : gives ? [L_RESET] : [];

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="log" />
      <Title>When the log can not answer: reset</Title>

      <Rise p={code} style={{ position: "absolute", left: 96, top: 210 }}>
        <CodePanel excerpt={CHANGES} lit={lit} concept={gives ? "log" : "fault"} />
      </Rise>

      {/* Case one: a cursor from another start of the widget host. */}
      <Rise p={epochCard} style={{ position: "absolute", left: 1150, top: 210, width: 674 }}>
        <Card title="case 1 · another start of the host" on={caseEpoch}>
          <Mono>since    &quot;{FIRST_CURSOR}&quot;</Mono>
          <Mono>epoch    &quot;{SECOND_EPOCH}&quot;</Mono>
          <div style={{ fontSize: 24, color: COLOR.muted, marginTop: 4 }}>cursor of the first run · epoch of the second run</div>
          <div style={{ opacity: memory, fontSize: 30, marginTop: 8 }}>The log lives only in memory.</div>
        </Card>
      </Rise>

      {/* Case two: a cursor older than the oldest record that the log keeps. */}
      <Rise p={oldCard} style={{ position: "absolute", left: 1150, top: 510, width: 674 }}>
        <Card title="case 2 · a cursor that is too old" on={caseOld}>
          <div style={{ fontSize: 24, color: COLOR.muted }}>{SIZE.file} · line {SIZE.line}</div>
          <Mono bg={tint(COLOR.log, caseOld ? 0.18 : 0)}>{SIZE.lines[0]}</Mono>
          <div style={{ opacity: shift }}>
            <div style={{ fontSize: 24, color: COLOR.muted, marginTop: 6 }}>logChange · line {SHIFT.line}</div>
            {SHIFT.lines.map((l, i) => (
              <Mono key={i}>{l}</Mono>
            ))}
          </div>
        </Card>
      </Rise>

      {/* The reset result of widget_await. */}
      <Rise p={result} style={{ position: "absolute", left: 96, top: 690, width: 1000 }}>
        <CodePanel excerpt={RESET_LINE} lit={[0]} concept="log" label={`mcp/src/index.ts @ ${RESET_LINE.commit} · line ${RESET_LINE.line}`} />
      </Rise>
      <Rise p={result} style={{ position: "absolute", left: 1150, top: 810, width: 674 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.log}`, borderRadius: 10, padding: "12px 22px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: 26, color: COLOR.muted }}>result shape</span>
            <Label kind="illustrative" />
          </div>
          <Mono>{`{"status": "reset",`}</Mono>
          <Mono>{` "cursor": "<epoch>:<seq>"}`}</Mono>
        </div>
      </Rise>
      <Rise p={next} style={{ position: "absolute", left: 96, top: 900, width: 1000, fontSize: 30, color: COLOR.agent }}>
        tool description: “{NEXT_STEP}”
      </Rise>

      <SourceTag p={code}>widgets/src/index.ts, mcp/src/index.ts @ 03bdb67d2d · run/ and haiku/ agent-mcp.jsonl (cursor, epoch)</SourceTag>
    </Ground>
  );
};
