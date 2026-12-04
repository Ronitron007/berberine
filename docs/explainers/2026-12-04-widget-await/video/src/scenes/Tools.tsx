// Scene tools (script.md): a tool request goes to the server, and its tool result goes back to the model. Real widget_describe.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "tools";
// ---- in-scene helper: JSON lines with paths, so one field (and its children) can light ----
type JL = { indent: number; text: string; path: string };
/** A string that starts with "§" prints raw (a fold mark such as "…"). */
const jsonLines = (value: unknown, flat = 44, indent = 0, key?: string, last = true, path = ""): JL[] => {
  const head = key === undefined ? "" : `"${key}": `;
  const comma = last ? "" : ",";
  const here = key === undefined ? path : path ? `${path}.${key}` : key;
  if (typeof value === "string" && value.startsWith("§")) return [{ indent, text: `${head}${value.slice(1)}${comma}`, path: here }];
  if (value !== null && typeof value === "object") {
    const isArr = Array.isArray(value);
    const entries = isArr ? (value as unknown[]).map((v, i) => [String(i), v] as const) : Object.entries(value as object);
    const [o, c] = isArr ? ["[", "]"] : ["{", "}"];
    const f = JSON.stringify(value).replace(/"§([^"]*)"/g, "$1");
    if (entries.length === 0 || f.length <= flat) return [{ indent, text: `${head}${f.replace(/,"/g, ', "').replace(/":/g, '": ')}${comma}`, path: here }];
    return [
      { indent, text: `${head}${o}`, path: here },
      ...entries.flatMap(([k, v], i) => jsonLines(v, flat, indent + 1, isArr ? undefined : k, i === entries.length - 1, isArr ? `${here}[${k}]` : here)),
      { indent, text: `${c}${comma}`, path: `${here}#end` },
    ];
  }
  return [{ indent, text: `${head}${JSON.stringify(value)}${comma}`, path: here }];
};
const litBy = (path: string, lit: string[]) => lit.some((p) => path === p || path.startsWith(`${p}.`) || path.startsWith(`${p}[`) || path === `${p}#end`);

const LinesPanel: React.FC<{ value: unknown; flat?: number; label?: React.ReactNode; lit?: string[]; concept?: Concept; fontSize?: number; slotAfter?: number; slot?: React.ReactNode; style?: React.CSSProperties }> = ({ value, flat = 44, label, lit = [], concept = "mcp", fontSize = 30, slotAfter, slot, style }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "16px 24px", ...style }}>
    {label && <div style={{ fontFamily: FONT.sans, fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>{label}</div>}
    {jsonLines(value, flat).map((line, i) => {
      const on = litBy(line.path, lit);
      return (
        <React.Fragment key={i}>
          <div style={{ fontFamily: FONT.mono, fontSize, lineHeight: 1.38, whiteSpace: "pre", paddingLeft: line.indent * fontSize * 1.2, background: on ? tint(COLOR[concept]) : "transparent", boxShadow: on ? `inset 3px 0 0 ${COLOR[concept]}` : "none" }}>{line.text}</div>
          {slotAfter === i && slot}
        </React.Fragment>
      );
    })}
  </div>
);
// ---- end helper ----

const req = data.describe.request;
const res = data.describe.response;
const sc = res.result.structuredContent;
const text = res.result.content[0].text;
const resShown = {
  id: res.id,
  result: {
    content: `§[{"type": ${JSON.stringify(res.result.content[0].type)}, "text": ${JSON.stringify(text.slice(0, 24)).slice(0, -1)}…"}]`,
    structuredContent: { slug: `§${JSON.stringify(sc.slug)}, "rev": ${sc.rev}, …`, state: sc.state },
    resultType: res.result.resultType,
  },
};

const ROW = { top: 250, h: 130 };
const BOXES: { key: string; label: string; concept: Concept; left: number; w: number }[] = [
  { key: "model", label: "model", concept: "agent", left: 96, w: 300 },
  { key: "client", label: "client", concept: "mcp", left: 760, w: 300 },
  { key: "server", label: "server", concept: "host", left: 1424, w: 400 },
];

const HArrow: React.FC<{ from: number; to: number; y: number; color: string; p: number; label: string; labelBelow?: boolean }> = ({ from, to, y, color, p, label, labelBelow = false }) => {
  const left = Math.min(from, to);
  const w = Math.abs(to - from);
  const right = to > from;
  return (
    <div style={{ position: "absolute", left, top: y, width: w, height: 3, opacity: p }}>
      <div style={{ position: "absolute", top: 0, left: right ? 0 : 16, right: right ? 16 : 0, borderTop: `3px solid ${color}` }} />
      <div style={{ position: "absolute", top: -9, [right ? "right" : "left"]: 0, width: 0, height: 0, borderTop: "10px solid transparent", borderBottom: "10px solid transparent", [right ? "borderLeft" : "borderRight"]: `16px solid ${color}` }} />
      <div style={{ position: "absolute", left: 0, right: 0, [labelBelow ? "top" : "bottom"]: 10, textAlign: "center", fontSize: 26, color, whiteSpace: "nowrap" }}>{label}</div>
    </div>
  );
};

export const Tools: React.FC = () => {
  const q = useBeat(SCENE, 0);
  const tool = useBeat(SCENE, 1);
  const def = useBeat(SCENE, 2);
  const decides = useBeat(SCENE, 3);
  const sends = useBeat(SCENE, 4);
  const runs = useBetween(SCENE, 5, 6);
  const back = useBeat(SCENE, 6);
  const toModel = usePhrase(SCENE, "goes back to the model", 6);
  const listOut = useBeat(SCENE, 7);
  const real = useBeat(SCENE, 7);
  const realOut = useBeat(SCENE, 8);
  const result = useBeat(SCENE, 8);
  const asData = usePhrase(SCENE, "and as data", 8) > 0;
  const path = useBeat(SCENE, 9);
  const reads = useBeat(SCENE, 10);
  const modelOn = useBetween(SCENE, 3, 4) || reads > 0;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>Tools: the model asks, the server answers</Title>

      {BOXES.map((b) => {
        const on = (b.key === "model" && modelOn) || (b.key === "server" && runs);
        return (
          <Rise key={b.key} p={q} style={{ position: "absolute", left: b.left, top: ROW.top, width: b.w, height: ROW.h }}>
            <div style={{ height: "100%", boxSizing: "border-box", border: `3px solid ${COLOR[b.concept]}`, background: tint(COLOR[b.concept], on ? 0.3 : 0.1), borderRadius: 12, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 600 }}>
              {b.label}
              {b.key === "model" && <span style={{ fontSize: 26, fontWeight: 400, opacity: reads }}>reads the answer</span>}
              {b.key === "server" && <span style={{ fontSize: 26, fontWeight: 400, opacity: runs ? 1 : 0 }}>runs the function</span>}
            </div>
          </Rise>
        );
      })}

      <HArrow from={396} to={760} y={ROW.top + 40} color={COLOR.agent} p={decides} label="use a tool" />
      <HArrow from={1060} to={1424} y={ROW.top + 40} color={COLOR.mcp} p={sends} label="request: name, input" />
      <HArrow from={1424} to={1060} y={ROW.top + 92} color={COLOR.mcp} p={back} label="response: tool result" labelBelow />
      <HArrow from={760} to={396} y={ROW.top + 92} color={COLOR.agent} p={toModel} label="tool result" labelBelow />

      <div style={{ opacity: 1 - listOut }}>
        <Rise p={tool} style={{ position: "absolute", left: 96, top: 470, fontSize: 34 }}>
          <span style={{ fontWeight: 600, color: COLOR.host }}>tool</span>
          <span style={{ opacity: def }}> = a function that the server offers and the model can use</span>
        </Rise>
        <Rise p={def} style={{ position: "absolute", left: 96, top: 540, width: 1728 }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>the tools of our server in the first run (summary.json, init)</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "10px 16px" }}>
            {data.initTools.map((t) => (
              <div key={t} style={{ fontFamily: FONT.mono, fontSize: 30, padding: "4px 12px", border: `2px solid ${COLOR.host}`, borderRadius: 6, background: COLOR.panel }}>{t}</div>
            ))}
          </div>
        </Rise>
      </div>

      <Rise p={real * (1 - realOut)} style={{ position: "absolute", left: 96, top: 470 }}>
        <LinesPanel label="tool request · client to server · run/agent-mcp.jsonl" value={req} flat={40} lit={["params"]} />
      </Rise>

      <Rise p={result} style={{ position: "absolute", left: 96, top: 440 }}>
        <LinesPanel label="tool result · server to client" value={resShown} flat={80} lit={asData ? ["result.structuredContent.state"] : ["result.content"]} concept="agent" />
      </Rise>

      {/* the tool result goes up to the model */}
      <svg width={1920} height={1080} style={{ position: "absolute", left: 0, top: 0, opacity: path, pointerEvents: "none" }}>
        <defs>
          <marker id="tipA" markerWidth="12" markerHeight="12" refX="8" refY="6" orient="auto">
            <path d="M0,0 L12,6 L0,12 z" fill={COLOR.agent} />
          </marker>
        </defs>
        <path d={`M 760 436 C 620 400, 420 430, 300 ${ROW.top + ROW.h + 10}`} stroke={COLOR.agent} strokeWidth={4} fill="none" markerEnd="url(#tipA)" />
      </svg>
      <SourceTag>run/agent-mcp.jsonl (tools/call widget_describe, id {req.id}) · summary.json (tools)</SourceTag>
    </Ground>
  );
};
