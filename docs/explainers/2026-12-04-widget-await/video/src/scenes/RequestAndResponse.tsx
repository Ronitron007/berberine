// Scene request_and_response (script.md): a real request (id 4) and its response (id 4), then the ticket at a counter.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "request_and_response";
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

const req = data.listWidgets.request;
const res = data.listWidgets.response;
const sc = res.result.structuredContent;
// The response with the long text item and the other widget fields folded to "…".
const resShown = {
  jsonrpc: res.jsonrpc,
  id: res.id,
  result: {
    content: "§[…]",
    structuredContent: { cursor: sc.cursor, widgets: sc.widgets.map((w) => `§{"slug": ${JSON.stringify(w.slug)}, …}`) },
    resultType: res.result.resultType,
  },
};

const Chip: React.FC<{ concept: Concept; on: boolean; children: React.ReactNode }> = ({ concept, on, children }) => (
  <div style={{ fontFamily: FONT.mono, fontSize: 30, padding: "8px 20px", borderRadius: 8, border: `3px solid ${on ? COLOR[concept] : COLOR.rule}`, background: on ? tint(COLOR[concept]) : COLOR.panel, color: on ? COLOR.ink : COLOR.muted }}>{children}</div>
);

const Flow: React.FC<{ dir: "right" | "left"; color: string; children: React.ReactNode }> = ({ dir, color, children }) => (
  <div style={{ position: "relative", width: 1000, height: 70 }}>
    <div style={{ position: "absolute", top: 44, left: dir === "left" ? 16 : 0, right: dir === "right" ? 16 : 0, borderTop: `3px solid ${color}` }} />
    <div style={{ position: "absolute", top: 35, [dir === "right" ? "right" : "left"]: 0, width: 0, height: 0, borderTop: "10px solid transparent", borderBottom: "10px solid transparent", [dir === "right" ? "borderLeft" : "borderRight"]: `18px solid ${color}` }} />
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, textAlign: "center", fontSize: 30, color }}>{children}</div>
  </div>
);

export const RequestAndResponse: React.FC = () => {
  const ends = useBeat(SCENE, 0);
  const kinds = useBeat(SCENE, 1);
  const reqDef = useBeat(SCENE, 2);
  const idTag = useBeat(SCENE, 3);
  const resDef = useBeat(SCENE, 4);
  const introOut = useBeat(SCENE, 5);
  const realReq = useBeat(SCENE, 6);
  const nameOn = useBetween(SCENE, 7, 8);
  const realRes = useBeat(SCENE, 8);
  const idsOn = useBetween(SCENE, 8, 10);
  const reqIdOn = useBetween(SCENE, 6, 7);
  const ticket = useBeat(SCENE, 10);
  const called = usePhrase(SCENE, "the shop calls that number", 11);
  const firstKinds = useBetween(SCENE, 1, 2);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>Request and response</Title>

      {/* the idea, before the real pair */}
      <div style={{ opacity: 1 - introOut }}>
        <Rise p={ends} style={{ position: "absolute", left: 96, top: 300, width: 300 }}>
          <div style={{ border: `3px solid ${COLOR.mcp}`, background: tint(COLOR.mcp, 0.12), borderRadius: 12, padding: "40px 24px", textAlign: "center", fontSize: 34, fontWeight: 600 }}>client</div>
        </Rise>
        <Rise p={ends} style={{ position: "absolute", left: 1524, top: 300, width: 300 }}>
          <div style={{ border: `3px solid ${COLOR.mcp}`, background: tint(COLOR.mcp, 0.12), borderRadius: 12, padding: "40px 24px", textAlign: "center", fontSize: 34, fontWeight: 600 }}>server</div>
        </Rise>
        <Rise p={ends} style={{ position: "absolute", left: 460, top: 230, width: 1000, textAlign: "center", fontSize: 30, color: COLOR.muted }}>small JSON messages</Rise>
        <Rise p={kinds} style={{ position: "absolute", left: 96, top: 560, display: "flex", gap: 20 }}>
          <Chip concept="mcp" on={firstKinds || reqDef > 0}>request</Chip>
          <Chip concept="mcp" on={firstKinds || resDef > 0}>response</Chip>
          <Chip concept="mcp" on={false}>notification</Chip>
        </Rise>
        <div style={{ position: "absolute", left: 460, top: 290 }}>
          <div style={{ opacity: reqDef }}>
            <Flow dir="right" color={COLOR.mcp}>
              request: asks for something <span style={{ fontFamily: FONT.mono, fontWeight: 600, opacity: idTag }}>· "id": n</span>
            </Flow>
          </div>
          <div style={{ opacity: resDef, marginTop: 10 }}>
            <Flow dir="left" color={COLOR.mcp}>
              response: the answer, <span style={{ fontFamily: FONT.mono, fontWeight: 600 }}>the same "id": n</span>
            </Flow>
          </div>
        </div>
        <Rise p={reqDef} style={{ position: "absolute", left: 96, top: 660 }}>
          <Label kind="illustrative" />
        </Rise>
      </div>

      {/* the real pair from the first run */}
      <Rise p={realReq} style={{ position: "absolute", left: 96, top: 230 }}>
        <LinesPanel label="request · client to server" value={req} flat={30} lit={idsOn || reqIdOn ? ["id"] : nameOn ? ["params.name"] : []} />
      </Rise>
      <Rise p={realRes} style={{ position: "absolute", left: 760, top: 230 }}>
        <LinesPanel label="response · server to client" value={resShown} flat={30} lit={idsOn ? ["id"] : []} />
      </Rise>

      <Rise p={ticket} style={{ position: "absolute", left: 1530, top: 300, width: 294 }}>
        <div style={{ position: "relative", border: `3px solid ${COLOR.log}`, background: COLOR.panel, borderRadius: 10, padding: "20px 0", textAlign: "center" }}>
          <div style={{ fontSize: 26, color: COLOR.muted }}>your ticket</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 120, fontWeight: 600, color: COLOR.log, lineHeight: 1.1 }}>{req.id}</div>
          <div style={{ position: "absolute", left: -14, top: "50%", width: 24, height: 24, borderRadius: 12, background: COLOR.paper, border: `3px solid ${COLOR.log}` }} />
          <div style={{ position: "absolute", right: -14, top: "50%", width: 24, height: 24, borderRadius: 12, background: COLOR.paper, border: `3px solid ${COLOR.log}` }} />
        </div>
        <div style={{ opacity: called, marginTop: 24, fontSize: 34, textAlign: "center" }}>
          "number <span style={{ fontFamily: FONT.mono, fontWeight: 600, color: COLOR.log }}>{res.id}</span>, ready"
        </div>
        <Label kind="illustrative" style={{ marginTop: 18 }} />
      </Rise>

      <SourceTag>run/agent-mcp.jsonl · tools/call widget_list, request and response id {req.id} (content and _meta folded to …)</SourceTag>
    </Ground>
  );
};
