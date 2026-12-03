// Scene held_call (script.md): widget_await holds the request open; examine the log, then listen, on one thread.
import React from "react";
import { Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Label } from "../components/Pieces";
import data from "../data.json";
import { COLOR, EASE, FONT, tint } from "../style";
import { beatSeconds, useBeat, usePhrase } from "../timing";

const SCENE = "held_call";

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

/** Wrap each line; `map[i]` gives the wrapped indexes of source line i. */
const wrap = (ex: Excerpt, max: number): { ex: Excerpt; map: number[][] } => {
  const lines: string[] = [];
  const map: number[][] = [];
  ex.lines.forEach((l) => {
    const w = wrapLine(l, max);
    map.push(w.map((_, k) => lines.length + k));
    lines.push(...w);
  });
  return { ex: { ...ex, lines }, map };
};

const EXAMINE = wrap(data.code.examineThenListen, 52);

const LOOP = data.code.awaitLoop;
const SEQUENCE: Excerpt = { ...LOOP, lines: [LOOP.lines[0], LOOP.lines[2], "⋮", LOOP.lines[7], "  ⋮", LOOP.lines[20]] };
const SEQ = wrap(SEQUENCE, 90);

const LISTEN_SRC = data.code.listen;
const LISTEN = wrap({ ...LISTEN_SRC, lines: [LISTEN_SRC.lines[0], LISTEN_SRC.lines[2], LISTEN_SRC.lines[3], LISTEN_SRC.lines[4]] }, 52);

const ARGS = data.awaitRequest.arguments;
const HELD_S = data.relative.answer;

/** The clock of the held request: from the request at 0 s to the answer of the first run. */
const Clock: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = useBeat(SCENE, 5);
  const named = useBeat(SCENE, 6);
  const answer = useBeat(SCENE, 7);
  const poll = useBeat(SCENE, 8);
  const grow = interpolate(frame, [beatSeconds(SCENE, 5) * fps, beatSeconds(SCENE, 7) * fps], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const L = 1170;
  const W = 620;
  const S = 6;
  const x = (s: number) => L + (s / S) * W;
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: L, top: 220, fontSize: 26, color: COLOR.muted }}>first run · widget_await request id {data.awaitRequest.id}</div>
      <div style={{ position: "absolute", left: L, top: 290, width: (x(HELD_S) - L) * grow, height: 56, background: tint(COLOR.mcp, 0.25), borderLeft: `4px solid ${COLOR.mcp}` }} />
      <div style={{ position: "absolute", left: L + 16, top: 290, lineHeight: "56px", fontFamily: FONT.mono, fontSize: 30, color: COLOR.mcp, opacity: named }}>held call</div>
      <div style={{ position: "absolute", left: L, top: 360, width: W, height: 2, background: COLOR.ink }} />
      {Array.from({ length: S + 1 }, (_, s) => (
        <div key={s} style={{ position: "absolute", left: x(s) - 30, top: 370, width: 60, textAlign: "center", fontFamily: FONT.mono, fontSize: 24, color: COLOR.muted }}>{s} s</div>
      ))}
      <div style={{ opacity: answer }}>
        <div style={{ position: "absolute", left: x(HELD_S) - 2, top: 270, width: 4, height: 96, background: COLOR.agent }} />
        <div style={{ position: "absolute", right: 96, top: 420, textAlign: "right", fontFamily: FONT.mono, fontSize: 30, color: COLOR.agent }}>
          answer at {HELD_S.toFixed(2)} s
        </div>
      </div>
      <div style={{ opacity: poll }}>
        <div style={{ position: "absolute", left: L, top: 500, display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontSize: 30, color: COLOR.fault }}>polling, for the same wait</span>
          <Label kind="illustrative" />
        </div>
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} style={{ position: "absolute", left: x(i * 0.5), top: 556, width: 20, height: 40, background: tint(COLOR.fault, 0.5), border: `2px solid ${COLOR.fault}` }} />
        ))}
      </div>
    </div>
  );
};

/** One thread: the examine and the listen run as one block, and a record can land only after it. */
const Thread: React.FC = () => {
  const p = useBeat(SCENE, 11);
  const one = useBeat(SCENE, 12);
  const land = usePhrase(SCENE, "can land in a gap", 12);
  const L = 1150;
  const top = 660;
  const block = (left: number, w: number, text: string, color: string, o = 1) => (
    <div style={{ position: "absolute", left, top: top + 40, width: w, height: 70, boxSizing: "border-box", border: `2px solid ${color}`, background: tint(color, 0.18), fontFamily: FONT.mono, fontSize: 24, lineHeight: "66px", textAlign: "center", opacity: o }}>{text}</div>
  );
  return (
    <div style={{ opacity: p }}>
      <div style={{ position: "absolute", left: L, top, fontSize: 30, fontWeight: 600, color: COLOR.host, opacity: one }}>one thread of the widget host</div>
      {block(L, 220, "changes(since)", COLOR.log)}
      {block(L + 220, 200, "listen(…)", COLOR.mcp)}
      {block(L + 470, 204, "record lands", COLOR.log, land)}
      <div style={{ position: "absolute", left: L, top: top + 122, width: 420, height: 14, borderLeft: `3px solid ${COLOR.ink}`, borderRight: `3px solid ${COLOR.ink}`, borderBottom: `3px solid ${COLOR.ink}` }} />
      <div style={{ position: "absolute", left: L, top: top + 146, width: 420, textAlign: "center", fontSize: 26 }}>no await between</div>
      <div style={{ position: "absolute", left: L, top: top + 200, width: 674, fontSize: 26, color: COLOR.muted }}>
        The body of new Promise runs at once, so listen runs before the await yields.
      </div>
    </div>
  );
};

export const HeldCall: React.FC = () => {
  const card = useBeat(SCENE, 1);
  const tool = useBeat(SCENE, 0);
  const since = useBeat(SCENE, 2);
  const phaseB = useBeat(SCENE, 3);
  const phaseC = useBeat(SCENE, 9);
  const b3 = useBeat(SCENE, 3);
  const b4 = useBeat(SCENE, 4);
  const b5 = useBeat(SCENE, 5);
  const b7 = useBeat(SCENE, 7);
  const examineLit = b3 > 0 && b4 === 0;
  const foundLit = b4 > 0;
  const listener = useBeat(SCENE, 9);
  const listenDef = useBeat(SCENE, 10);
  const between = useBeat(SCENE, 11) > 0;

  const bLit = examineLit ? EXAMINE.map[1] : foundLit ? EXAMINE.map[3] : [];
  const cLit = between ? [...SEQ.map[0], ...SEQ.map[5]] : SEQ.map[5];

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>widget_await: a held call</Title>

      {/* Phase A: the new tool and its cursor. */}
      <div style={{ opacity: 1 - phaseB }}>
        <Rise p={tool} style={{ position: "absolute", left: 96, top: 220, width: 1728 }}>
          <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "16px 24px" }}>
            <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 6 }}>tools/list · the one new tool of the spec</div>
            <div style={{ fontFamily: FONT.mono, fontSize: 44, fontWeight: 600, color: COLOR.mcp, opacity: card }}>widget_await</div>
            <div style={{ fontSize: 30, lineHeight: 1.35, marginTop: 10, opacity: card }}>{data.tools.widget_await.description}</div>
          </div>
        </Rise>
        <Rise p={since} style={{ position: "absolute", left: 96, top: 620 }}>
          <CodePanel excerpt={{ file: "", commit: "", line: 0, lines: [`"since": "${ARGS.since}"`] }} lit={[0]} concept="log" label="arguments of request id 6 · the cursor, as before" />
        </Rise>
      </div>

      {/* Phase B: examine the log; with no match, hold the request. */}
      <div style={{ opacity: phaseB * (1 - phaseC) }}>
        <div style={{ position: "absolute", left: 96, top: 220, width: 1020 }}>
          <CodePanel excerpt={EXAMINE.ex} lit={bLit} concept="log" />
        </div>
        <Rise p={b4} style={{ position: "absolute", left: 96, top: 640, fontSize: 30, width: 1020 }}>
          a match, and its call does not still run → answer at once
        </Rise>
        <Rise p={b5} style={{ position: "absolute", left: 96, top: 700, fontSize: 30, width: 1020 }}>
          no match → keep the request open
        </Rise>
        <Rise p={b7} style={{ position: "absolute", left: 96, top: 760, fontSize: 30, width: 1020, color: COLOR.mcp }}>
          held call = a request that the server answers later, when it has news
        </Rise>
        <Clock />
      </div>

      {/* Phase C: the listener, examined and added on one thread. */}
      <div style={{ opacity: phaseC }}>
        <Rise p={listener} style={{ position: "absolute", left: 96, top: 220 }}>
          <CodePanel excerpt={SEQ.ex} lit={cLit} concept="mcp" label={`${LOOP.file} @ ${LOOP.commit} · lines ${LOOP.line}, ${LOOP.line + 2}, ${LOOP.line + 7}, ${LOOP.line + 20}`} />
        </Rise>
        <Rise p={listenDef} style={{ position: "absolute", left: 96, top: 640, width: 1020 }}>
          <CodePanel excerpt={LISTEN.ex} lit={LISTEN.map[2]} concept="log" label={`${LISTEN_SRC.file} · line ${LISTEN_SRC.line} · the change log calls each listener`} />
        </Rise>
        <Thread />
      </div>

      <SourceTag p={tool}>run/agent-mcp.jsonl (tools/list, request id 6) · mcp/src/index.ts, widgets/src/index.ts @ 03bdb67d2d</SourceTag>
    </Ground>
  );
};
