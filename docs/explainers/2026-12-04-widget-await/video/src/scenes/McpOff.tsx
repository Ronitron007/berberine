// Scene mcp_off (script.md): a held wait outlived the MCP plugin; heldWaits ends each wait with server-stopped, 517 ms in the check.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "mcp_off";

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
const wrap = (ex: Excerpt, max: number): Excerpt => ({ ...ex, lines: ex.lines.flatMap((l) => wrapLine(l, max)) });

const plain = (md: string) => md.replace(/\*\*|`/g, "");
const FINDING = plain(data.spec.review[2][0]);
const [ENDS_WHEN, ENDS_HOW, ENDS_PROOF] = data.spec.endsMcp.map(plain);
const MS = ENDS_PROOF.match(/\d+ ms/)?.[0] ?? ENDS_PROOF;

const HELD = data.code.heldWaits;
const NEXT = wrap(data.code.serverStoppedNext, 50);
const CHECK = wrap(data.code.checkMcpOff, 92);

export const McpOff: React.FC = () => {
  const finding = useBeat(SCENE, 0);
  const plugin = useBeat(SCENE, 1);
  const stops = useBeat(SCENE, 2);
  const set = useBeat(SCENE, 3);
  const end = useBeat(SCENE, 4);
  const error = usePhrase(SCENE, "server stopped", 4);
  const again = useBeat(SCENE, 5);
  const check = useBeat(SCENE, 6);
  const ms = useBeat(SCENE, 7);
  const gone = usePhrase(SCENE, "listener was gone", 7);
  const litSet = useBetween(SCENE, 3, 4);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>Finding: a wait outlives the MCP server</Title>

      <Rise p={finding} style={{ position: "absolute", left: 96, top: 214, fontSize: 30 }}>
        review finding · <span style={{ fontFamily: FONT.mono, color: COLOR.fault }}>{FINDING}</span>
      </Rise>

      {/* The widget host with the MCP plugin inside it. */}
      <Rise p={plugin} style={{ position: "absolute", left: 96, top: 300, width: 700, height: 330 }}>
        <div style={{ height: "100%", boxSizing: "border-box", border: `3px solid ${COLOR.host}`, borderRadius: 12, background: tint(COLOR.host, 0.08), padding: "14px 20px" }}>
          <div style={{ fontSize: 30, fontWeight: 600, color: COLOR.host }}>widget host</div>
          <div style={{ marginTop: 14, border: `3px ${stops > 0 ? "dashed" : "solid"} ${COLOR.mcp}`, borderRadius: 10, background: COLOR.panel, padding: "12px 18px", opacity: 1 - 0.4 * end }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 30, color: COLOR.mcp }}>plugin @deepwidgets/mcp</div>
            <div style={{ display: "flex", gap: 14, marginTop: 12, alignItems: "center", opacity: set }}>
              {[1, 2].map((i) => (
                <div key={i} style={{ fontFamily: FONT.mono, fontSize: 24, border: `2px solid ${COLOR.mcp}`, borderRadius: 6, padding: "4px 10px", background: tint(end > 0 ? COLOR.fault : COLOR.mcp, 0.18), textDecoration: end > 0 ? "line-through" : "none" }}>
                  held wait
                </div>
              ))}
              <Label kind="illustrative" />
            </div>
          </div>
          <div style={{ fontSize: 30, marginTop: 16, color: COLOR.fault, opacity: stops }}>{ENDS_WHEN}, while the host runs</div>
        </div>
      </Rise>

      <Rise p={set} style={{ position: "absolute", left: 860, top: 300, width: 964 }}>
        <CodePanel excerpt={HELD} lit={litSet ? [0] : end > 0 ? [1, 2, 3] : []} concept="mcp" />
      </Rise>

      <Rise p={error} style={{ position: "absolute", left: 860, top: 562, width: 964 }}>
        <CodePanel excerpt={NEXT} lit={again > 0 ? NEXT.lines.map((_, i) => i) : []} concept="fault" label={`tool error and its next step · line ${NEXT.line}`} />
      </Rise>

      <Rise p={check} style={{ position: "absolute", left: 96, top: 800, width: 1728 }}>
        <CodePanel excerpt={CHECK} lit={CHECK.lines.map((_, i) => i)} concept="call" label={`the check · ${CHECK.file} @ ${CHECK.commit} · line ${CHECK.line}`} />
      </Rise>

      <Rise p={ms} style={{ position: "absolute", left: 96, top: 640, width: 740 }}>
        <span style={{ fontFamily: FONT.mono, fontSize: 64, fontWeight: 600, color: COLOR.call }}>{MS}</span>
        <span style={{ fontSize: 30, marginLeft: 16 }}>after the row turned off</span>
        <div style={{ fontSize: 26, color: COLOR.muted, opacity: gone }}>{ENDS_HOW.split(". ")[0]}.</div>
      </Rise>

      <SourceTag p={finding}>docs/specs/widget-turn-delivery.md (ends, review) · mcp/src/index.ts, tools/widgets-mcp.mjs @ 03bdb67d2d</SourceTag>
    </Ground>
  );
};
