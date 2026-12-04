// Scene time_limits (script.md): the time limit of each agent app on a log time axis, and the limits of widget_await.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat } from "../timing";

const SCENE = "time_limits";

// Values parsed from the spec rows (turn_delivery client table) and the code lines, so no number is typed by hand.
const codexCell = data.spec.clientCodex[1];
const claudeCell = data.spec.clientClaude[1];
const codexS = Number(codexCell.match(/default (\d+) s/)![1]);
const claudeH = Number(claudeCell.match(/about (\d+) h/)![1]);
const backMin = Number(claudeCell.match(/runs (\d+) minutes/)![1]);
const codexVar = codexCell.match(/`([^`]+)`/)![1];
const claudeVar = claudeCell.match(/`([^`]+)`/)![1];
const consts = data.code.awaitConsts;
const constMs = (name: string) => Number(consts.lines.find((l) => l.includes(name))!.match(/= ([\d_]+)/)![1].replace(/_/g, ""));
const defaultS = constMs("AWAIT_DEFAULT_MS") / 1000;
const maxS = constMs("AWAIT_MAX_MS") / 1000;

const AX = { left: 520, right: 1800, min: 1, max: 200_000 };
const x = (s: number) => AX.left + (Math.log10(s / AX.min) / Math.log10(AX.max / AX.min)) * (AX.right - AX.left);
const TICKS: [number, string][] = [
  [1, "1 s"],
  [10, "10 s"],
  [60, "1 min"],
  [600, "10 min"],
  [3600, "1 h"],
  [86_400, "1 day"],
];
const AXIS_Y = 690;

const Bar: React.FC<{ p: number; top: number; s: number; color: string; name: string; sub: string; value: string }> = ({ p, top, s, color, name, sub, value }) => (
  <div style={{ opacity: p }}>
    <div style={{ position: "absolute", left: 96, top: top - 6, width: 410 }}>
      <div style={{ fontSize: 34, fontWeight: 600 }}>{name}</div>
      <div style={{ fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted }}>{sub}</div>
    </div>
    <div style={{ position: "absolute", left: AX.left, top, width: (x(s) - AX.left) * p, height: 52, background: tint(color, 0.35), borderRight: `4px solid ${color}` }} />
    {x(s) > 1500 ? (
      <div style={{ position: "absolute", right: 1920 - x(s) + 18, top: top + 6, fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color, whiteSpace: "nowrap" }}>{value}</div>
    ) : (
      <div style={{ position: "absolute", left: x(s) + 14, top: top + 6, fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color, whiteSpace: "nowrap" }}>{value}</div>
    )}
  </div>
);

export const TimeLimits: React.FC = () => {
  const q = useBeat(SCENE, 1);
  const noNum = useBeat(SCENE, 2);
  const axis = useBeat(SCENE, 3);
  const codex = useBeat(SCENE, 4);
  const claude = useBeat(SCENE, 5);
  const back = useBeat(SCENE, 6);
  const ours = useBeat(SCENE, 7);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" />
      <Title>How long can a tool call wait?</Title>

      <Rise p={noNum} style={{ position: "absolute", left: 96, top: 225, fontSize: 34 }}>
        MCP specification: <span style={{ color: COLOR.fault, fontWeight: 600 }}>no number</span>
        <span style={{ color: COLOR.muted, opacity: axis }}> · each agent app sets its own limit</span>
      </Rise>
      <Rise p={q * (1 - noNum)} style={{ position: "absolute", left: 96, top: 225, fontSize: 34 }}>How long before a server must answer a tool request?</Rise>

      <Bar p={codex} top={320} s={codexS} color={COLOR.agent} name="Codex" sub={codexVar} value={`${codexS} s`} />
      <Bar p={claude} top={430} s={claudeH * 3600} color={COLOR.agent} name="Claude Code" sub={claudeVar} value={`about ${claudeH} h`} />
      <div style={{ opacity: back }}>
        <div style={{ position: "absolute", left: x(backMin * 60) - 2, top: 410, width: 4, height: 92, background: COLOR.fault }} />
        <div style={{ position: "absolute", left: x(backMin * 60) + 12, top: 500, fontSize: 30, color: COLOR.fault, fontWeight: 600 }}>main chat: background after {backMin} min</div>
      </div>
      <Bar p={ours} top={580} s={maxS} color={COLOR.mcp} name="widget_await" sub="AWAIT_MAX_MS" value={`${maxS} s`} />
      <div style={{ opacity: ours }}>
        <div style={{ position: "absolute", left: x(defaultS) - 2, top: 570, width: 4, height: 72, background: COLOR.ink }} />
        <div style={{ position: "absolute", left: x(defaultS) - 260, top: 536, width: 250, textAlign: "right", whiteSpace: "nowrap", fontFamily: FONT.mono, fontSize: 24 }}>default {defaultS} s</div>
        <div style={{ position: "absolute", left: x(codexS) - 1, top: 310, width: 2, height: AXIS_Y - 310, borderLeft: `2px dashed ${COLOR.agent}` }} />
      </div>

      <div style={{ opacity: axis }}>
        <div style={{ position: "absolute", left: AX.left, top: AXIS_Y, width: AX.right - AX.left, height: 2, background: COLOR.ink }} />
        {TICKS.map(([s, t]) => (
          <div key={t} style={{ position: "absolute", left: x(s) - 60, top: AXIS_Y + 10, width: 120, textAlign: "center", fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted }}>
            {t}
          </div>
        ))}
        <div style={{ position: "absolute", left: 96, top: AXIS_Y - 14, fontSize: 24, color: COLOR.muted }}>log time axis</div>
      </div>

      <Rise p={ours} style={{ position: "absolute", left: 96, top: 790 }}>
        <CodePanel excerpt={consts} lit={[0, 2]} concept="mcp" />
      </Rise>
      <Rise p={ours} style={{ position: "absolute", left: 1430, top: 800, width: 394, fontSize: 34 }}>
        answer in less than <span style={{ fontWeight: 600, color: COLOR.agent }}>{codexS} s</span>, the lowest limit that we know
      </Rise>

      <SourceTag>docs/specs/widget-turn-delivery.md (client rows, web docs) · {consts.file} @ {consts.commit}</SourceTag>
    </Ground>
  );
};
