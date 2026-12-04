// Scene client_and_server (script.md): the agent app holds the model and the client; the MCP server lives in the widget host.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween } from "../timing";

const SCENE = "client_and_server";

/** One "key": value per line, so a short object fits a narrow box. */
const KeyLines: React.FC<{ label: string; value: Record<string, unknown>; style?: React.CSSProperties }> = ({ label, value, style }) => {
  const entries = Object.entries(value);
  return (
    <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "12px 20px", ...style }}>
      <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 4 }}>{label}</div>
      {entries.map(([k, v], i) => (
        <div key={k} style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>
          "{k}": {JSON.stringify(v)}
          {i < entries.length - 1 ? "," : ""}
        </div>
      ))}
    </div>
  );
};

const Frame: React.FC<{ concept: Concept; on: boolean; style: React.CSSProperties; children?: React.ReactNode }> = ({ concept, on, style, children }) => (
  <div style={{ position: "absolute", boxSizing: "border-box", border: `3px solid ${COLOR[concept]}`, background: tint(COLOR[concept], on ? 0.2 : 0.08), borderRadius: 14, ...style }}>{children}</div>
);

const Head: React.FC<{ concept: Concept; children: React.ReactNode; sub?: React.ReactNode }> = ({ concept, children, sub }) => (
  <div style={{ padding: "14px 22px" }}>
    <span style={{ fontSize: 34, fontWeight: 600, color: COLOR[concept] }}>{children}</span>
    {sub && <span style={{ fontSize: 30, marginLeft: 14 }}>{sub}</span>}
  </div>
);

export const ClientAndServer: React.FC = () => {
  const mcp = useBeat(SCENE, 0);
  const sides = useBeat(SCENE, 1);
  const app = useBeat(SCENE, 2);
  const appInfo = useBeat(SCENE, 3);
  const model = useBeat(SCENE, 4);
  const client = useBeat(SCENE, 5);
  const clientDef = useBeat(SCENE, 6);
  const server = useBeat(SCENE, 7);
  const litModel = useBetween(SCENE, 9, 10);
  const litClient = useBeat(SCENE, 10) > 0;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>Two sides of MCP</Title>

      <Rise p={mcp} style={{ position: "absolute", left: 760, top: 136, fontSize: 34, whiteSpace: "nowrap" }}>
        <span style={{ fontWeight: 600, color: COLOR.mcp }}>MCP</span> = Model Context Protocol
      </Rise>

      {/* side one: the agent app */}
      <div style={{ opacity: sides }}>
        <div style={{ position: "absolute", left: 96, top: 222, width: 1000, height: 720, border: `3px dashed ${COLOR.rule}`, borderRadius: 16 }} />
        <div style={{ position: "absolute", left: 1216, top: 222, width: 608, height: 720, border: `3px dashed ${COLOR.rule}`, borderRadius: 16 }} />
      </div>

      <div style={{ opacity: app }}>
        <Frame concept="agent" on={false} style={{ left: 96, top: 222, width: 1000, height: 720 }}>
          <Head concept="agent" sub="such as Claude Code or Codex">agent app</Head>
        </Frame>
      </div>
      <Rise p={appInfo} style={{ position: "absolute", left: 126, top: 300 }}>
        <KeyLines label="clientInfo · Claude Code in our run" value={data.clientInfo} />
      </Rise>

      <Rise p={model} style={{ position: "absolute", left: 126, top: 500, width: 430 }}>
        <div style={{ border: `3px solid ${COLOR.agent}`, background: litModel ? tint(COLOR.agent, 0.3) : COLOR.panel, borderRadius: 12, padding: "20px 24px" }}>
          <div style={{ fontSize: 34, fontWeight: 600 }}>model</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, marginTop: 4 }}>{data.model}</div>
        </div>
        <div style={{ marginTop: 20, border: `2px solid ${COLOR.rule}`, background: COLOR.panel, borderRadius: 12, padding: "14px 24px", fontSize: 34 }}>chat</div>
      </Rise>

      <Rise p={client} style={{ position: "absolute", left: 646, top: 500, width: 420 }}>
        <div style={{ border: `3px solid ${COLOR.mcp}`, background: litClient ? tint(COLOR.mcp, 0.3) : COLOR.panel, borderRadius: 12, padding: "20px 24px" }}>
          <div style={{ fontSize: 34, fontWeight: 600, color: COLOR.mcp }}>client</div>
          <div style={{ fontSize: 30, marginTop: 6, opacity: clientDef }}>talks to one MCP server</div>
          <div style={{ fontSize: 24, color: COLOR.muted, marginTop: 10 }}>protocolVersion in our run</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30 }}>{JSON.stringify(data.protocolVersion)}</div>
        </div>
      </Rise>

      {/* model to client */}
      <div style={{ position: "absolute", left: 556, top: 556, width: 90, height: 3, background: COLOR.ink, opacity: client * (litClient ? 1 : 0.5) }} />

      {/* side two: the widget host with the MCP server */}
      <div style={{ opacity: server }}>
        <Frame concept="host" on={false} style={{ left: 1216, top: 222, width: 608, height: 720 }}>
          <Head concept="host">widget host</Head>
        </Frame>
      </div>
      <Rise p={server} style={{ position: "absolute", left: 1246, top: 470, width: 548 }}>
        <div style={{ border: `3px solid ${COLOR.mcp}`, background: COLOR.panel, borderRadius: 12, padding: "18px 22px" }}>
          <div style={{ fontSize: 34, fontWeight: 600, color: COLOR.mcp, marginBottom: 10 }}>MCP server</div>
          <KeyLines label="serverInfo" value={data.serverInfo} />
        </div>
      </Rise>
      {/* client to server */}
      <div style={{ position: "absolute", left: 1066, top: 556, width: 180, height: 3, background: COLOR.mcp, opacity: server }} />

      <SourceTag>run/agent-mcp.jsonl (server/discover: clientInfo, serverInfo, protocolVersion) · summary.json (model)</SourceTag>
    </Ground>
  );
};
