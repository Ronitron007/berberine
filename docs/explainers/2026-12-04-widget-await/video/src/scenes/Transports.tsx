// Scene transports (script.md): two pipes (stdio and HTTP), then the real chain of the run from mcp-config.json.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import { Arrow, Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "transports";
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

const cut = (v: unknown, n: number) => {
  const s = JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
const LINES = [data.listWidgets.request, data.describe.request].map((m) => cut(m, 58));

const cfg = data.mcpConfig;
const a = cfg.args;
const iTee = a.indexOf("tee.mjs");
const iAdapter = a.indexOf("adapter.js");

const End: React.FC<{ p: number; left: number; children: React.ReactNode }> = ({ p, left, children }) => (
  <Rise p={p} style={{ position: "absolute", left, top: 270, width: 250, height: 500 }}>
    <div style={{ height: "100%", boxSizing: "border-box", border: `3px solid ${COLOR.mcp}`, background: tint(COLOR.mcp, 0.1), borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 600 }}>{children}</div>
  </Rise>
);

const Pipe: React.FC<{ p: number; top: number; on: boolean; name: React.ReactNode; children?: React.ReactNode }> = ({ p, top, on, name, children }) => (
  <div style={{ position: "absolute", left: 370, top, width: 1180, opacity: p }}>
    <div style={{ height: 96, borderRadius: 48, border: `4px solid ${on ? COLOR.mcp : COLOR.rule}`, background: on ? tint(COLOR.mcp, 0.1) : COLOR.panel, display: "flex", alignItems: "center", padding: "0 40px", fontSize: 34, fontWeight: 600, color: on ? COLOR.mcp : COLOR.muted }}>{name}</div>
    {children}
  </div>
);

const ChainBox: React.FC<{ concept: Concept; w: number; title: string; sub?: string }> = ({ concept, w, title, sub }) => (
  <div style={{ width: w, boxSizing: "border-box", border: `3px solid ${COLOR[concept]}`, background: tint(COLOR[concept], 0.12), borderRadius: 12, padding: "16px 18px", textAlign: "center" }}>
    <div style={{ fontFamily: concept === "agent" || concept === "host" ? FONT.sans : FONT.mono, fontSize: 30, fontWeight: 600 }}>{title}</div>
    {sub && <div style={{ fontFamily: FONT.mono, fontSize: 24, color: COLOR.ink, marginTop: 6 }}>{sub}</div>}
  </div>
);

export const Transports: React.FC = () => {
  const ends = useBeat(SCENE, 0);
  const word = useBeat(SCENE, 1);
  const two = useBeat(SCENE, 2);
  const stdio = useBetween(SCENE, 3, 5);
  const lines = usePhrase(SCENE, "one JSON message on each line", 4);
  const child = usePhrase(SCENE, "as a child program", 4);
  const http = useBetween(SCENE, 5, 7);
  const post = useBeat(SCENE, 6);
  const phase2 = useBeat(SCENE, 7);
  const cc = useBeat(SCENE, 8);
  const adapterDef = useBeat(SCENE, 9);
  const toHost = useBeat(SCENE, 10);
  const cfgOn = useBetween(SCENE, 8, 9);
  const argsOn = useBeat(SCENE, 10) > 0;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>{phase2 > 0.5 ? "deepWidgets uses both" : "Transports: the pipe of the messages"}</Title>

      <div style={{ opacity: 1 - phase2 }}>
        <End p={ends} left={96}>client</End>
        <End p={ends} left={1574}>server</End>
        <Rise p={word} style={{ position: "absolute", left: 370, top: 210, fontSize: 34 }}>
          <span style={{ fontWeight: 600, color: COLOR.mcp }}>transport</span> = the pipe for the messages · MCP defines two
        </Rise>
        <Pipe p={two} top={290} on={stdio} name="stdio: standard input and standard output">
          <div style={{ opacity: child, fontSize: 30, color: COLOR.muted, marginTop: 10 }}>the client starts the server as a child program</div>
          <Rise p={lines} style={{ marginTop: 10, background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "10px 20px" }}>
            {LINES.map((l, i) => (
              <div key={i} style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>
                {l}
                <span style={{ color: COLOR.mcp, fontWeight: 600 }}> \n</span>
              </div>
            ))}
          </Rise>
        </Pipe>
        <Pipe p={two} top={640} on={http} name="HTTP">
          <Rise p={post} style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 20 }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 30, background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "8px 20px" }}>
              <span style={{ fontWeight: 600, color: COLOR.mcp }}>POST</span> /mcp · one message in the body
            </div>
            <Label kind="illustrative" />
          </Rise>
        </Pipe>
      </div>

      {/* the real chain of the first run */}
      <div style={{ position: "absolute", left: 96, top: 250, display: "flex", alignItems: "center" }}>
        <Rise p={cc}>
          <ChainBox concept="agent" w={270} title="Claude Code" sub={`"type": "${cfg.type}"`} />
        </Rise>
        <Rise p={cc}>
          <Arrow width={120} label="stdio" color={COLOR.mcp} style={{ margin: "0 8px" }} />
        </Rise>
        <Rise p={cc}>
          <ChainBox concept="muted" w={330} title={`${cfg.command} ${a[iTee]}`} sub={`records ${a[iTee + 1]}`} />
        </Rise>
        <Rise p={cc}>
          <Arrow width={120} label="stdio" color={COLOR.mcp} style={{ margin: "0 8px" }} />
        </Rise>
        <Rise p={cc}>
          <ChainBox concept="mcp" w={440} title={`${a[iAdapter - 1]} ${a[iAdapter]}`} sub={a.slice(iAdapter + 1).join(" ")} />
        </Rise>
        <Rise p={toHost}>
          <Arrow width={120} label="HTTP" color={COLOR.mcp} style={{ margin: "0 8px" }} />
        </Rise>
        <Rise p={toHost}>
          <ChainBox concept="host" w={250} title="widget host" />
        </Rise>
      </div>
      <Rise p={adapterDef} style={{ position: "absolute", left: 790, top: 430, width: 1034, fontSize: 34 }}>
        <span style={{ fontWeight: 600, color: COLOR.mcp }}>adapter</span>: a program that connects one transport to the other
      </Rise>
      <Rise p={cc} style={{ position: "absolute", left: 96, top: 430 }}>
        <LinesPanel label="run/mcp-config.json · the server entry of the run" value={cfg} flat={30} lit={cfgOn ? ["type", "command"] : argsOn ? ["args"] : []} />
      </Rise>

      <SourceTag>{phase2 > 0.5 ? "run/mcp-config.json (paths shortened)" : "run/agent-mcp.jsonl (two real lines, cut at 58 characters)"}</SourceTag>
    </Ground>
  );
};
