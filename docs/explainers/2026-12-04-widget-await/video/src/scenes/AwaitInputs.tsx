// Scene await_inputs (script.md): the real inputSchema of widget_await row by row, the three results and an error, then excludeSelf.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Label, Table, Ticket } from "../components/Pieces";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "await_inputs";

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
const one = (ex: Excerpt, i: number, max: number): Excerpt => ({ ...ex, line: ex.line + i, lines: wrapLine(ex.lines[i].trim(), max) });

const SCHEMA = data.tools.widget_await.inputSchema;
const PROPS = Object.entries(SCHEMA.properties).map(([k, v]) => [k, JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ')]);

const ANSWER = data.answer.body;
const TIMEOUT_SRC = data.code.awaitLoop.lines[5];
/** The timeout branch of the real return line. */
const TIMEOUT: Excerpt = {
  ...data.code.awaitLoop,
  line: data.code.awaitLoop.line + 5,
  lines: [TIMEOUT_SRC.match(/found\.length === 0 \?/)![0], `  ${TIMEOUT_SRC.match(/\{ status: 'timeout', cursor: read\.cursor \}/)![0]}`, "  : …"],
};
const RESET = one(data.code.awaitLoop, 1, 46);
const SERVER_STOPPED = one(data.code.serverStoppedNext, 0, 46);
const EXCLUDE = one(data.code.awaitMatches, 4, 60);

const Card: React.FC<{ title: string; concept: Concept; p: number; left: number; top: number; children: React.ReactNode }> = ({ title, concept, p, left, top, children }) => (
  <Rise p={p} style={{ position: "absolute", left, top, width: 852 }}>
    <div style={{ background: COLOR.panel, border: `3px solid ${COLOR[concept]}`, borderRadius: 10, padding: "14px 22px", height: 330, boxSizing: "border-box" }}>
      <div style={{ fontFamily: FONT.mono, fontSize: 34, fontWeight: 600, color: COLOR[concept], marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  </Rise>
);

const Mono: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>{children}</div>
);

const Src: React.FC<{ children: React.ReactNode }> = ({ children }) => <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 4 }}>{children}</div>;

export const AwaitInputs: React.FC = () => {
  const table = useBeat(SCENE, 0);
  const since = useBeat(SCENE, 1);
  const slugs = usePhrase(SCENE, "slugs", 2);
  const kinds = usePhrase(SCENE, "kinds", 2);
  const actions = usePhrase(SCENE, "and actions", 2);
  const exclude = useBeat(SCENE, 3);
  const limit = useBeat(SCENE, 4);
  const results = useBeat(SCENE, 5);
  const error = usePhrase(SCENE, "or an error", 5);
  const changed = useBeat(SCENE, 6);
  const timeout = useBeat(SCENE, 7);
  const reset = useBeat(SCENE, 8);
  const game = useBeat(SCENE, 9);
  const move = useBeat(SCENE, 10);
  const person = usePhrase(SCENE, "move of the person", 10);
  const own = useBeat(SCENE, 11);

  const order = ["since", "slugs", "kinds", "actions", "excludeSelf", "timeoutMs"];
  const ps = [since, slugs, kinds, actions, exclude, limit];
  const shown = ps.filter((p) => p > 0).length;
  const litRow = shown > 0 ? shown - 1 : undefined;
  const rows = order.map((k) => PROPS.find(([n]) => n === k)!);

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>The inputs and the results of widget_await</Title>

      {/* Phase A: the inputSchema, one row for each input as the voice names it. */}
      <div style={{ opacity: table * (1 - results) }}>
        <div style={{ position: "absolute", left: 96, top: 210, width: 1728 }}>
          <Table head={["input", `inputSchema.properties · required: ${JSON.stringify(SCHEMA.required)}`]} rows={rows} shown={shown} mono={[0, 1]} widths={[300, 1428]} lit={litRow} concept="mcp" />
        </div>
        <Rise p={limit} style={{ position: "absolute", left: 96, top: 720 }}>
          <CodePanel excerpt={data.code.awaitConsts} lit={[0, 2]} concept="mcp" />
        </Rise>
      </div>

      {/* Phase B: three results and an error. */}
      <div style={{ opacity: results * (1 - game) }}>
        <Card title="changed" concept="call" p={changed} left={96} top={210}>
          <Src>first run · result of request id {data.answer.id}</Src>
          <Mono>{`"status": "${ANSWER.status}",\n"cursor": "${ANSWER.cursor}",\n"changes": [`}</Mono>
          <Ticket record={ANSWER.changes[0]} style={{ margin: "4px 0 4px 36px" }} />
          <Mono>]</Mono>
        </Card>
        <Card title="timeout" concept="log" p={timeout} left={972} top={210}>
          <Src>{TIMEOUT.file} · line {TIMEOUT.line}</Src>
          {TIMEOUT.lines.map((l, i) => (
            <Mono key={i}>{l}</Mono>
          ))}
          <div style={{ fontSize: 30, marginTop: 8 }}>only a cursor: wait again from it</div>
        </Card>
        <Card title="reset" concept="log" p={reset} left={96} top={580}>
          <Src>{RESET.file} · line {RESET.line}</Src>
          {RESET.lines.map((l, i) => (
            <Mono key={i}>{l}</Mono>
          ))}
          <div style={{ fontSize: 30, marginTop: 8 }}>read the widget again</div>
        </Card>
        <Card title="tool error" concept="fault" p={error} left={972} top={580}>
          <Src>for example · {SERVER_STOPPED.file} · line {SERVER_STOPPED.line}</Src>
          {SERVER_STOPPED.lines.map((l, i) => (
            <Mono key={i}>{l}</Mono>
          ))}
        </Card>
      </div>

      {/* Phase C: a game. The moves are an illustration; the code line is real. */}
      <div style={{ opacity: game }}>
        <div style={{ position: "absolute", left: 96, top: 220, display: "flex", alignItems: "center", gap: 16 }}>
          <span style={{ fontSize: 34, fontWeight: 600 }}>A game</span>
          <Label kind="illustrative" />
        </div>
        <Rise p={move} style={{ position: "absolute", left: 96, top: 300, display: "flex", alignItems: "center", gap: 20 }}>
          <Ticket record={{ seq: 11, kind: "state", action: "move", by: "<agent id>" }} showBy style={{ background: own > 0 ? tint(COLOR.fault, 0.18) : COLOR.panel }} />
          <span style={{ fontSize: 30, color: COLOR.agent }}>the agent writes its move, then waits</span>
        </Rise>
        <Rise p={person} style={{ position: "absolute", left: 96, top: 380, display: "flex", alignItems: "center", gap: 20 }}>
          <Ticket record={{ seq: 12, kind: "state", action: "move", by: "user" }} showBy />
          <span style={{ fontSize: 30, color: COLOR.page }}>the move of the person: the wake it wants</span>
        </Rise>
        <Rise p={own} style={{ position: "absolute", left: 96, top: 480, fontSize: 30, color: COLOR.fault }}>
          without excludeSelf, the wait ends at record 11, the agent&apos;s own move
        </Rise>
        <Rise p={game} style={{ position: "absolute", left: 96, top: 600 }}>
          <CodePanel excerpt={EXCLUDE} lit={[0]} concept="mcp" label={`the matcher of widget_await · ${EXCLUDE.file} · line ${EXCLUDE.line}`} />
        </Rise>
      </div>

      <SourceTag p={table}>run/agent-mcp.jsonl (tools/list, request id 6 result) · mcp/src/index.ts @ 03bdb67d2d</SourceTag>
    </Ground>
  );
};
