// Scene real_run_setup (script.md): the model, the command, the exact prompt, the review widget, the adapter, and the person script.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "real_run_setup";

type Excerpt = { file: string; commit: string; line: number; lines: string[] };

/** Chosen real code lines (by index) that wrap inside a panel, each with its line number. */
const WrapCode: React.FC<{ excerpt: Excerpt; pick: number[]; lit?: number[]; concept?: Concept; label?: string }> = ({ excerpt, pick, lit = [], concept = "host", label }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
    <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>{label ?? `${excerpt.file}${excerpt.commit ? ` @ ${excerpt.commit}` : ""}`}</div>
    {pick.map((i, k) => {
      const on = lit.includes(i);
      const gap = k > 0 && pick[k - 1] !== i - 1;
      return (
        <div key={i} style={{ display: "flex", fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, marginTop: gap ? 10 : 0, background: on ? tint(COLOR[concept]) : "transparent", boxShadow: on ? `inset 3px 0 0 ${COLOR[concept]}` : "none" }}>
          <span style={{ width: 80, flex: "0 0 80px", color: COLOR.muted }}>{excerpt.line + i}</span>
          <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{excerpt.lines[i]}</span>
        </div>
      );
    })}
  </div>
);

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Command flags: each " --flag" of the real command. The long mcp-config path keeps its last two parts.
const FLAGS = data.command
  .split(" --")
  .slice(1)
  .map((f) => "--" + f.replace(/^(mcp-config=).*\/(runs\/[^/]+\/mcp-config\.json)$/, "$1…/$2"));
const LIT_FLAGS = ["--tools=", "--allowedTools=", "--strict-mcp-config", "--mcp-config="];

const PROMPT = data.prompt.split(/(?<=\.)\s+/);

const CommandPanel: React.FC = () => {
  const p = useBeat(SCENE, 2);
  const lit = usePhrase(SCENE, "only the deepWidgets tools", 2) > 0;
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: 300 }}>
      <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
        <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 10 }}>run/command.txt · claude -p '&lt;prompt&gt;' with its flags</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px" }}>
          {FLAGS.map((f) => {
            const on = lit && LIT_FLAGS.some((l) => f.startsWith(l));
            return (
              <span key={f} style={{ fontFamily: FONT.mono, fontSize: 30, padding: "0 6px", background: on ? tint(COLOR.agent) : "transparent", boxShadow: on ? `inset 3px 0 0 ${COLOR.agent}` : "none" }}>
                {f}
              </span>
            );
          })}
        </div>
      </div>
    </Rise>
  );
};

const PromptPanel: React.FC = () => {
  const p = useBeat(SCENE, 3);
  const ask = useBeat(SCENE, 4) > 0;
  const keep = useBeat(SCENE, 5) > 0;
  const litOf = (s: string): Concept | null => {
    if (keep && s.startsWith("Do not")) return "fault";
    if (ask && (s.startsWith("Wait until") || s.startsWith("Then tell"))) return "agent";
    return null;
  };
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: 640 }}>
      <div style={{ background: COLOR.panel, border: `3px solid ${COLOR.agent}`, borderRadius: 10, padding: "14px 22px" }}>
        <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>run/prompt.txt · the exact prompt</div>
        <div style={{ fontSize: 34, lineHeight: 1.4 }}>
          {PROMPT.map((s, i) => {
            const c = litOf(s);
            return (
              <span key={i} style={{ background: c ? tint(COLOR[c]) : "transparent", fontWeight: c ? 600 : 400 }}>
                {s}
                {i < PROMPT.length - 1 ? " " : ""}
              </span>
            );
          })}
        </div>
      </div>
    </Rise>
  );
};

const Actions: React.FC = () => {
  const p = useBeat(SCENE, 6);
  const get = useBeat(SCENE, 7) > 0;
  const draft = useBeat(SCENE, 8) > 0;
  const submit = useBetween(SCENE, 9, 99);
  const ex = data.code.reviewActions;
  const pick = submit ? range(8, 18) : range(0, 7);
  const lit = submit ? range(12, 15) : draft ? range(2, 7) : get ? [1] : [];
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: 220 }}>
      <WrapCode excerpt={ex} pick={pick} lit={lit} concept="page" label={`the widget review · ${ex.file} · its three actions`} />
    </Rise>
  );
};

const McpConfig: React.FC = () => {
  const p = useBeat(SCENE, 10);
  const tee = usePhrase(SCENE, "a small program", 10) > 0;
  const c = data.mcpConfig;
  const parts = [c.command, ...c.args];
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: 220 }}>
      <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
        <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>run/mcp-config.json · type <span style={{ fontFamily: FONT.mono, color: COLOR.mcp }}>{c.type}</span></div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
          {parts.map((a, i) => {
            const concept: Concept | null = tee && (a === "tee.mjs" || a === "agent-mcp.jsonl") ? "mcp" : a === "adapter.js" ? "host" : null;
            return (
              <span key={i} style={{ fontFamily: FONT.mono, fontSize: 30, padding: "2px 8px", background: concept ? tint(COLOR[concept]) : "transparent", boxShadow: concept ? `inset 3px 0 0 ${COLOR[concept]}` : "none" }}>
                {a}
              </span>
            );
          })}
        </div>
      </div>
    </Rise>
  );
};

// The person script: sleeps and calls read from the real lines.
const ps = data.code.personScript;
const sleepMs = (i: number) => Number(ps.lines[i].match(/sleep\(([\d_]+)\)/)![1].replace(/_/g, ""));
const call = (i: number) => {
  const m = ps.lines[i].match(/action: '(\w+)', args: \{ choice: '(\w+)'/)!;
  return { action: m[1], choice: m[2] };
};
// The sleeps after the loop that waits for a held wait.
const SLEEP_LINES = ps.lines.map((l, i) => (i > 8 && /await sleep\(/.test(l) ? i : -1)).filter((i) => i >= 0);
const DRAFT_LINE = ps.lines.findIndex((l) => l.includes("'saveDraft'"));
const SUBMIT_LINE = ps.lines.findIndex((l) => l.includes("'submit'"));
const T_DRAFT = SLEEP_LINES.filter((i) => i < DRAFT_LINE).reduce((s, i) => s + sleepMs(i), 0) / 1000;
const T_SUBMIT = T_DRAFT + SLEEP_LINES.filter((i) => i > DRAFT_LINE && i < SUBMIT_LINE).reduce((s, i) => s + sleepMs(i), 0) / 1000;

const AX = { left: 160, right: 1700, y: 900, s: 5.5 };
const ax = (s: number) => AX.left + (s / AX.s) * (AX.right - AX.left);

const Mark: React.FC<{ s: number; text: string; concept: Concept; p: number }> = ({ s, text, concept, p }) => (
  <div style={{ opacity: p }}>
    <div style={{ position: "absolute", left: ax(s) - 1, top: AX.y - 70, width: 3, height: 70, background: COLOR[concept] }} />
    <div style={{ position: "absolute", left: ax(s) - 10, top: AX.y - 10, width: 20, height: 20, borderRadius: 10, background: COLOR[concept] }} />
    <div style={{ position: "absolute", left: Math.max(96, ax(s) - 200), width: 400, top: AX.y - 118, textAlign: s === 0 ? "left" : "center", fontFamily: FONT.mono, fontSize: 30, color: COLOR[concept], fontWeight: 600 }}>{text}</div>
  </div>
);

const Person: React.FC = () => {
  const p = useBeat(SCENE, 11);
  const held = useBeat(SCENE, 12);
  const draft = useBeat(SCENE, 13);
  const submit = useBeat(SCENE, 14);
  const d = call(DRAFT_LINE);
  const s = call(SUBMIT_LINE);
  const lit = submit > 0 ? [SUBMIT_LINE] : draft > 0 ? [DRAFT_LINE] : held > 0 ? [5] : [];
  return (
    <>
      <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: 220 }}>
        <WrapCode excerpt={ps} pick={[4, 5, ...SLEEP_LINES.filter((i) => i < DRAFT_LINE), DRAFT_LINE, ...SLEEP_LINES.filter((i) => i > DRAFT_LINE && i < SUBMIT_LINE), SUBMIT_LINE]} lit={lit} concept="page" label={`the person · ${ps.file} · through the page route`} />
      </Rise>
      <div style={{ opacity: p }}>
        <div style={{ position: "absolute", left: AX.left, top: AX.y - 1, width: AX.right - AX.left, height: 2, background: COLOR.ink }} />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} style={{ position: "absolute", left: ax(i) - 30, width: 60, top: AX.y + 16, textAlign: "center", fontFamily: FONT.mono, fontSize: 26, color: COLOR.muted }}>{i} s</div>
        ))}
      </div>
      <Mark s={0} text="held wait" concept="mcp" p={held} />
      <Mark s={T_DRAFT} text={`${d.action} ${d.choice}`} concept="page" p={draft} />
      <Mark s={T_SUBMIT} text={`${s.action} ${s.choice}`} concept="page" p={submit} />
    </>
  );
};

export const RealRunSetup: React.FC = () => {
  const model = useBeat(SCENE, 1);
  const partA = useBeat(SCENE, 6);
  const partB = useBeat(SCENE, 10);
  const partC = useBeat(SCENE, 11);
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" awaited />
      <Title>The real run</Title>

      <div style={{ opacity: 1 - partA }}>
        <Rise p={model} style={{ position: "absolute", left: 96, top: 225, display: "flex", gap: 20, alignItems: "baseline" }}>
          <span style={{ fontSize: 26, color: COLOR.muted }}>summary.json · init.model</span>
          <span style={{ fontFamily: FONT.mono, fontSize: 34, fontWeight: 600, color: COLOR.agent }}>{data.model}</span>
          <span style={{ fontSize: 26, color: COLOR.muted }}>client</span>
          <span style={{ fontFamily: FONT.mono, fontSize: 30 }}>{`${data.clientInfo.name} ${data.clientInfo.version}`}</span>
        </Rise>
        <CommandPanel />
        <PromptPanel />
      </div>

      <div style={{ opacity: 1 - partB }}>
        <Actions />
      </div>
      <div style={{ opacity: 1 - partC }}>
        <McpConfig />
      </div>
      <Person />

      <SourceTag>runs/claude-2026-12-03T17-46-30-002Z · command.txt, prompt.txt, mcp-config.json, summary.json · spikes/widget-await</SourceTag>
    </Ground>
  );
};
