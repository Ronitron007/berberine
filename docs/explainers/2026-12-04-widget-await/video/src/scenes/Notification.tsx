// Scene notification (script.md): the real ack notification with an empty slot where an id would be, and the listen request.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween } from "../timing";

const SCENE = "notification";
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

const ack = data.ack;
// The listen request as the run sent it: data.json keeps its notifications filter, which sat under params.
const listen = { id: data.listen.id, method: data.listen.method, params: { notifications: data.listen.notifications } };

const Chip: React.FC<{ concept: Concept; on: boolean; children: React.ReactNode }> = ({ concept, on, children }) => (
  <div style={{ fontFamily: FONT.mono, fontSize: 30, padding: "8px 20px", borderRadius: 8, border: `3px solid ${on ? COLOR[concept] : COLOR.rule}`, background: on ? tint(COLOR[concept]) : COLOR.panel, color: on ? COLOR.ink : COLOR.muted }}>{children}</div>
);

const Slot: React.FC<{ on: boolean }> = ({ on }) => (
  <div style={{ marginLeft: 36, margin: "4px 0 4px 36px", display: "inline-block", fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.3, padding: "0 14px", border: `3px dashed ${COLOR.fault}`, borderRadius: 6, color: COLOR.fault, background: on ? tint(COLOR.fault) : "transparent" }}>
    no "id"
  </div>
);

export const Notification: React.FC = () => {
  const kinds = useBeat(SCENE, 0);
  const noId = useBeat(SCENE, 1);
  const noAnswer = useBeat(SCENE, 2);
  const introOut = useBeat(SCENE, 3);
  const real = useBeat(SCENE, 3);
  const tells = useBetween(SCENE, 4, 5);
  const listenIn = useBeat(SCENE, 5);
  const listenOut = useBeat(SCENE, 6);
  const parts = useBetween(SCENE, 6, 7);
  const note = useBeat(SCENE, 7);
  const lanes = useBeat(SCENE, 9);
  const lane2 = useBeat(SCENE, 10);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>Notification: a message with no id</Title>

      <div style={{ opacity: 1 - introOut }}>
        <Rise p={kinds} style={{ position: "absolute", left: 96, top: 260, display: "flex", gap: 20 }}>
          <Chip concept="mcp" on={false}>request</Chip>
          <Chip concept="mcp" on={false}>response</Chip>
          <Chip concept="mcp" on>notification</Chip>
        </Rise>
        <Rise p={noId} style={{ position: "absolute", left: 96, top: 380, fontSize: 34 }}>
          <span style={{ fontFamily: FONT.mono, fontWeight: 600, color: COLOR.mcp }}>notification</span> = a message with{" "}
          <span style={{ fontFamily: FONT.mono, color: COLOR.fault, fontWeight: 600 }}>no "id"</span>
        </Rise>
        <Rise p={noAnswer} style={{ position: "absolute", left: 96, top: 480, display: "flex", alignItems: "center", gap: 24, fontSize: 34 }}>
          <div style={{ border: `3px solid ${COLOR.mcp}`, borderRadius: 12, padding: "16px 24px" }}>sender</div>
          <div style={{ width: 300, borderTop: `3px solid ${COLOR.mcp}` }} />
          <div style={{ border: `3px solid ${COLOR.mcp}`, borderRadius: 12, padding: "16px 24px" }}>receiver</div>
          <div style={{ color: COLOR.fault, fontWeight: 600 }}>must not answer</div>
        </Rise>
      </div>

      <Rise p={real * (1 - listenIn * (1 - listenOut))} style={{ position: "absolute", left: 96, top: 230 }}>
        <LinesPanel
          label="notification · server to client · run/agent-mcp.jsonl"
          value={ack}
          flat={44}
          lit={parts ? ["method", "params"] : tells ? ["method"] : []}
          slotAfter={1}
          slot={<Slot on={parts} />}
        />
      </Rise>

      <Rise p={listenIn * (1 - listenOut)} style={{ position: "absolute", left: 96, top: 230 }}>
        <LinesPanel label="the listen request that it accepts · client to server · run/agent-mcp.jsonl" value={listen} flat={44} lit={["id"]} />
        <div style={{ fontSize: 34, width: 1200, marginTop: 30 }}>
          <span style={{ fontFamily: FONT.mono, fontWeight: 600, color: COLOR.mcp }}>listen request</span>: a request that stays open, so the server can send notifications on it
        </div>
      </Rise>

      <Rise p={note} style={{ position: "absolute", left: 1300, top: 240, width: 524 }}>
        <div style={{ background: "#FFF6C9", border: `2px solid ${COLOR.log}`, borderRadius: 4, padding: "26px 28px", transform: "rotate(-2deg)", fontSize: 34 }}>
          a note on the counter
          <div style={{ fontSize: 30, color: COLOR.muted, marginTop: 10 }}>read it · no reply</div>
        </div>
        <Label kind="illustrative" style={{ marginTop: 22 }} />
      </Rise>

      <div style={{ position: "absolute", left: 96, top: 800, fontSize: 34 }}>
        <Rise p={lanes} style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <span style={{ width: 280, fontFamily: FONT.mono, color: COLOR.mcp, fontWeight: 600 }}>request</span>
          <span style={{ width: 160, borderTop: `3px solid ${COLOR.mcp}` }} />
          <span>a response comes back, with the same id</span>
        </Rise>
        <Rise p={lane2} style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 30 }}>
          <span style={{ width: 280, fontFamily: FONT.mono, color: COLOR.mcp, fontWeight: 600 }}>notification</span>
          <span style={{ width: 160, borderTop: `3px dashed ${COLOR.fault}` }} />
          <span style={{ color: COLOR.fault }}>nothing comes back</span>
        </Rise>
      </div>

      <SourceTag>run/agent-mcp.jsonl · notifications/subscriptions/acknowledged and subscriptions/listen of Claude Code</SourceTag>
    </Ground>
  );
};
