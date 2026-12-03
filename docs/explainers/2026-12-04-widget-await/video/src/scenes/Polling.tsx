// Scene polling (script.md): the real widget_changes tool, then a loop of calls with an empty answer.
import React from "react";
import { Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { JsonPanel } from "../components/Json";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, EASE, FONT, tint } from "../style";
import { beatSeconds, phraseSeconds, useBeat, usePhrase } from "../timing";

const SCENE = "polling";

const TOOL = data.tools.widget_changes;
const CURSOR = data.listWidgets.response.result.structuredContent.cursor;

const CHIP_W = 300;
const CHIP_GAP = 32;
const ROW_TOP = [640, 790];
const CALLS = 10;

/** One call of the loop. Each call enters `every` seconds after the one before it. */
const Chip: React.FC<{ i: number; start: number; every: number; empty: number }> = ({ i, start, every, empty }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const at = (start + i * every) * fps;
  const p = interpolate(frame, [at, at + 12], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const row = Math.floor(i / 5);
  const col = i % 5;
  return (
    <div style={{ position: "absolute", left: 96 + col * (CHIP_W + CHIP_GAP), top: ROW_TOP[row], width: CHIP_W, opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>
      <div style={{ border: `2px solid ${COLOR.mcp}`, borderRadius: 8, background: COLOR.panel, fontFamily: FONT.mono, overflow: "hidden" }}>
        <div style={{ background: tint(COLOR.mcp, 0.18), padding: "4px 12px", fontSize: 24, color: COLOR.mcp }}>
          #{i + 1} widget_changes
        </div>
        <div style={{ padding: "6px 12px", fontSize: 30, background: tint(COLOR.fault, 0.18 * empty) }}>&quot;changes&quot;: []</div>
      </div>
      {col < 4 && <div style={{ position: "absolute", left: CHIP_W + 4, top: 40, fontSize: 30, color: COLOR.muted, opacity: p }}>→</div>}
    </div>
  );
};

export const Polling: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tool = useBeat(SCENE, 0);
  const name = useBeat(SCENE, 1);
  const input = useBeat(SCENE, 2);
  const answer = useBeat(SCENE, 3);
  const word = useBeat(SCENE, 5);
  const def = useBeat(SCENE, 6);
  const cost = useBeat(SCENE, 8);
  const empty = useBeat(SCENE, 9);
  const again = usePhrase(SCENE, "again and again", 4);

  const loopStart = phraseSeconds(SCENE, "again and again", 4);
  const every = (beatSeconds(SCENE, 9) + 1 - loopStart) / CALLS;
  const count = Math.max(0, Math.min(CALLS, Math.floor((frame / fps - loopStart) / every) + 1));

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="log" />
      <Title>Before: ask again and again</Title>

      <Rise p={tool} style={{ position: "absolute", left: 96, top: 210, width: 1060 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "16px 24px" }}>
          <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 6 }}>tools/list · tool</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 40, fontWeight: 600, color: COLOR.mcp, background: tint(COLOR.mcp, 0.18 * name), display: "inline-block", padding: "0 8px" }}>widget_changes</div>
          <div style={{ fontSize: 30, lineHeight: 1.35, marginTop: 10 }}>{TOOL.description}</div>
        </div>
      </Rise>

      <Rise p={input} style={{ position: "absolute", left: 1200, top: 210, width: 624 }}>
        <JsonPanel label="inputSchema.properties" value={TOOL.inputSchema.properties} lit={["since"]} concept="log" />
      </Rise>
      <Rise p={answer} style={{ position: "absolute", left: 1200, top: 370, width: 624 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: 26, color: COLOR.muted }}>answer shape</span>
            <Label kind="illustrative" />
          </div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>{`{"cursor": "${CURSOR}",\n "changes": [ … ]}`}</div>
        </div>
      </Rise>

      {/* The loop of calls. The count is an illustration. */}
      <div style={{ position: "absolute", left: 96, top: 560, display: "flex", alignItems: "center", gap: 18, opacity: again }}>
        <span style={{ fontFamily: FONT.mono, fontSize: 34, fontWeight: 600, color: COLOR.agent }}>agent: calls {count}</span>
        <Label kind="illustrative" />
        <span style={{ fontSize: 34, fontWeight: 600, color: COLOR.fault, marginLeft: 30, opacity: word }}>polling</span>
        <span style={{ fontSize: 30, color: COLOR.ink, opacity: def }}>= ask on a schedule, with no knowledge of a change</span>
      </div>
      {Array.from({ length: CALLS }, (_, i) => (
        <Chip key={i} i={i} start={loopStart} every={every} empty={empty} />
      ))}

      <Rise p={cost} style={{ position: "absolute", left: 96, top: 950, fontSize: 30, color: COLOR.agent }}>
        each call = one tool request = model time and money
      </Rise>

      <SourceTag p={tool}>run/agent-mcp.jsonl · tools/list (widget_changes) · cursor from the widget_list answer</SourceTag>
    </Ground>
  );
};
