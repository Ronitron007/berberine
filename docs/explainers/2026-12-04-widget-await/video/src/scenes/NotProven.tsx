// Scene not_proven (script.md): a checklist of what the runs do not prove, each item with its data from data.json.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat } from "../timing";

const SCENE = "not_proven";

const RUNS = data.runs;
const models = [...new Set(RUNS.map((r) => r.model))].map((m) => `${RUNS.filter((r) => r.model === m).length} × ${m}`).join(", ");
const statuses = RUNS.map((r) => r.awaitAnswers.map((a) => a.body.status).join(" ")).join(" | ");
const submitOutcomes = RUNS.map((r) => r.records.find((x) => x.kind === "call" && x.action === "submit")?.outcome ?? "?").join(", ");
const sleeps = data.code.personScript.lines
  .map((l, i) => (i > 8 ? l.match(/await sleep\(([\d_]+)\)/)?.[1] : undefined))
  .filter(Boolean)
  .map((s) => `sleep(${s})`)
  .join(" · ");
const status = data.spec.status.replace(/\*\*/g, "");
const interact = data.modes.find((m) => m.name === "interact")!;

const Item: React.FC<{ p: number; title: string; children: React.ReactNode }> = ({ p, title, children }) => (
  <Rise p={p} style={{ display: "flex", gap: 22, alignItems: "flex-start", marginBottom: 16 }}>
    <div style={{ width: 34, height: 34, flex: "0 0 34px", border: `3px solid ${COLOR.fault}`, borderRadius: 6, marginTop: 4 }} />
    <div style={{ width: 640, flex: "0 0 640px", fontSize: 34, lineHeight: 1.25 }}>{title}</div>
    <div style={{ flex: 1, fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.3, color: COLOR.ink, overflowWrap: "anywhere" }}>{children}</div>
  </Rise>
);

export const NotProven: React.FC = () => {
  const b = (i: number) => useBeat(SCENE, i);
  const runs = b(1);
  const person = b(3);
  const limit = b(4);
  const failed = b(5);
  const desktop = b(6);
  const plugins = b(9);
  const merged = b(10);
  const decides = b(12) > 0;
  const [first, ...rest] = status.split(/(?<=\.)\s+/);
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" awaited />
      <Title>What the runs do not prove</Title>
      <div style={{ position: "absolute", left: 96, right: 96, top: 222 }}>
        <Item p={runs} title={`${RUNS.length} runs, 1 client: ${data.clientInfo.name}`}>
          <span style={{ opacity: b(2) }}>{models}</span>
        </Item>
        <Item p={person} title="The person: the same fast script">
          {sleeps}
        </Item>
        <Item p={limit} title="No wait reached its time limit; the loop on timeout never ran">
          {`awaitAnswers status: ${statuses}`}
        </Item>
        <Item p={failed} title="No failed submit">
          {`submit call outcome: ${submitOutcomes}`}
        </Item>
        <Item p={desktop} title="A widget host with no desktop app; no real page sent the clicks">
          <span style={{ fontFamily: FONT.sans, fontSize: 30 }}>the person script posted to the page route</span>
        </Item>
        <Item p={plugins} title="Not cut off: Claude Code loaded its built-in plugins">
          {`init.plugins per run: ${data.runs.map((r) => `${r.model.replace("claude-", "")} ${r.plugins.length}`).join(", ")}`}
        </Item>
        <Item p={merged} title="No code merged; the tool is on the experiment branch">
          <span>
            {`interact: ${interact.tools.map((t) => (t === "widget_await" ? "[widget_await]" : t)).join(", ")}`}
          </span>
        </Item>
      </div>
      <Rise p={b(11)} style={{ position: "absolute", left: 96, right: 96, top: 930 }}>
        <div style={{ fontSize: 34 }}>
          <span style={{ color: COLOR.muted, fontSize: 26 }}>spec turn_delivery: </span>
          <span style={{ fontWeight: 600 }}>{first}</span> {rest[0]}{" "}
          <span style={{ background: decides ? tint(COLOR.agent) : "transparent", fontWeight: decides ? 600 : 400 }}>{rest.slice(1).join(" ")}</span>
        </div>
      </Rise>
      <SourceTag>runs/ run, haiku, sonnet2 · summary.json, timing.json, changes.json · run-experiment.mjs · specs/widget-turn-delivery.md</SourceTag>
    </Ground>
  );
};
