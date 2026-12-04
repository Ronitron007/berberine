// Scene resources (script.md): a resource notification carries only the address (spec example). Our server offers no resources.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween } from "../timing";

const SCENE = "resources";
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

const ex = data.mcpSpecExamples;
const uri = ex.updated.params.uri;
const listen = { id: data.listen.id, method: data.listen.method, params: { notifications: data.listen.notifications } };
const caps = data.discover.result.capabilities;

const Lane: React.FC<{ p: number; top: number; dir: "right" | "left"; color: string; dashed?: boolean; children: React.ReactNode }> = ({ p, top, dir, color, dashed = false, children }) => (
  <div style={{ position: "absolute", left: 420, top, width: 820, height: 60, opacity: p }}>
    <div style={{ position: "absolute", top: 46, left: dir === "left" ? 16 : 0, right: dir === "right" ? 16 : 0, borderTop: `3px ${dashed ? "dashed" : "solid"} ${color}` }} />
    <div style={{ position: "absolute", top: 37, [dir === "right" ? "right" : "left"]: 0, width: 0, height: 0, borderTop: "10px solid transparent", borderBottom: "10px solid transparent", [dir === "right" ? "borderLeft" : "borderRight"]: `16px solid ${color}` }} />
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, textAlign: "center", fontSize: 28, color }}>{children}</div>
  </div>
);

const Who: React.FC<{ concept: Concept; ok: boolean; children: React.ReactNode }> = ({ concept, ok, children }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14, border: `3px solid ${COLOR[concept]}`, background: tint(COLOR[concept], 0.12), borderRadius: 12, padding: "12px 22px", fontSize: 34 }}>
    {children}
    <span style={{ fontWeight: 600, color: ok ? COLOR.call : COLOR.fault }}>{ok ? "gets it" : "? not in MCP"}</span>
  </div>
);

export const Resources: React.FC = () => {
  const offer = useBeat(SCENE, 0);
  const def = useBeat(SCENE, 1);
  const lis = useBeat(SCENE, 2);
  const notif = useBeat(SCENE, 3);
  const onlyAddr = useBeat(SCENE, 4);
  const noData = useBeat(SCENE, 5);
  const readAgain = useBeat(SCENE, 6);
  const phase2 = useBeat(SCENE, 7);
  const capIn = useBeat(SCENE, 8);
  const capOn = useBetween(SCENE, 8, 9);
  const listenIn = useBeat(SCENE, 9);
  const filterOn = useBeat(SCENE, 9) > 0;
  const client = useBeat(SCENE, 11);
  const model = useBeat(SCENE, 12);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>{phase2 > 0.5 ? "What Claude Code asked for" : "Resources"}</Title>

      <div style={{ opacity: 1 - phase2 }}>
        <Rise p={offer} style={{ position: "absolute", left: 96, top: 250, width: 300 }}>
          <div style={{ border: `3px solid ${COLOR.mcp}`, background: tint(COLOR.mcp, 0.12), borderRadius: 12, padding: "36px 24px", textAlign: "center", fontSize: 34, fontWeight: 600 }}>client</div>
        </Rise>
        <Rise p={offer} style={{ position: "absolute", left: 1264, top: 230, width: 560 }}>
          <div style={{ border: `3px solid ${COLOR.host}`, background: tint(COLOR.host, 0.12), borderRadius: 12, padding: "18px 24px" }}>
            <div style={{ fontSize: 34, fontWeight: 600 }}>server · resource</div>
            <div style={{ opacity: def, fontSize: 26, marginTop: 6 }}>a piece of data with an address</div>
            <div style={{ opacity: def, fontFamily: FONT.mono, fontSize: 30, marginTop: 4 }}>{uri}</div>
          </div>
        </Rise>
        <Lane p={lis} top={236} dir="right" color={COLOR.mcp}>listen request: changes of this resource</Lane>
        <Lane p={notif} top={306} dir="left" color={COLOR.mcp}>notification: the resource changed</Lane>
        <Lane p={readAgain} top={376} dir="right" color={COLOR.mcp} dashed>read the resource again</Lane>

        <Rise p={onlyAddr} style={{ position: "absolute", left: 96, top: 500 }}>
          <LinesPanel label={ex.label} value={ex.updated} flat={30} lit={["params.uri"]} />
          <Label kind="spec example" style={{ marginTop: 14 }} />
        </Rise>
        <Rise p={noData} style={{ position: "absolute", left: 1140, top: 560, width: 684 }}>
          <div style={{ border: `3px dashed ${COLOR.fault}`, borderRadius: 10, padding: "18px 24px", fontSize: 34, color: COLOR.fault }}>no new data in the message, only the address</div>
        </Rise>
      </div>

      {/* phase two: the real runs */}
      <Rise p={capIn} style={{ position: "absolute", left: 1150, top: 230, width: 674 }}>
        <LinesPanel label="our server: capabilities (discover answer, id 0)" value={caps} flat={20} lit={capOn ? ["tools"] : []} concept="host" />
        <div style={{ marginTop: 14, fontSize: 34, color: COLOR.fault, fontWeight: 600 }}>no "resources" key: no resources</div>
      </Rise>
      <Rise p={listenIn} style={{ position: "absolute", left: 96, top: 230 }}>
        <LinesPanel label={`Claude Code: its one listen request (same filter in each run: ${data.runs.map((r) => JSON.stringify(r.listenFilters[0])).every((f, _, all) => f === all[0]) ? "yes" : "no"})`} value={listen} flat={30} lit={filterOn ? ["params.notifications"] : []} />
      </Rise>
      <div style={{ position: "absolute", left: 96, top: 800, display: "flex", gap: 30 }}>
        <Rise p={client}>
          <Who concept="mcp" ok>
            client
          </Who>
        </Rise>
        <Rise p={model}>
          <Who concept="agent" ok={false}>
            model
          </Who>
        </Rise>
      </div>

      <SourceTag>{phase2 > 0.5 ? "run/agent-mcp.jsonl (subscriptions/listen; discover answer)" : "MCP specification 2026-07-28, server/resources (example)"}</SourceTag>
    </Ground>
  );
};
