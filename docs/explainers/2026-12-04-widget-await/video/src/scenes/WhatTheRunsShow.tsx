// Scene what_the_runs_show (script.md): the guide line about a submission next to the tool description, the inference, and the costs.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Label } from "../components/Pieces";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "what_the_runs_show";

const PHRASE = "kind call";
const GUIDE_LINE = data.guide.split("\n").find((l) => l.includes("To wait for a submission"))!.replace(/^-\s*/, "");
const DESC = data.awaitDescription;
const DESC_HAS = DESC.includes(PHRASE);

/** Text with one phrase lit when `on`. */
const WithPhrase: React.FC<{ text: string; on: boolean }> = ({ text, on }) => {
  const i = text.indexOf(PHRASE);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span style={{ background: on ? tint(COLOR.call, 0.3) : "transparent", boxShadow: on ? `inset 0 -4px 0 ${COLOR.call}` : "none", fontWeight: on ? 600 : 400 }}>{PHRASE}</span>
      {text.slice(i + PHRASE.length)}
    </>
  );
};

const Flow: React.FC<{ from: string; what: string; who: string; color: string; p: number }> = ({ from, what, who, color, p }) => (
  <Rise p={p} style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 12, fontSize: 30 }}>
    <span style={{ fontFamily: FONT.mono, color: COLOR.mcp, width: 270 }}>{from}</span>
    <span style={{ color: COLOR.muted }}>→</span>
    <span style={{ fontWeight: 600, color, width: 230 }}>{what}</span>
    <span style={{ color: COLOR.muted }}>→</span>
    <span>{who}</span>
  </Rise>
);

export const WhatTheRunsShow: React.FC = () => {
  const guide = useBeat(SCENE, 1);
  const guideLit = usePhrase(SCENE, "wait for the kind call", 2) > 0;
  const skip = useBeat(SCENE, 3);
  const desc = useBeat(SCENE, 4);
  const no = useBeat(SCENE, 6);
  const infer = useBeat(SCENE, 7);
  const f1 = useBeat(SCENE, 8);
  const f2 = useBeat(SCENE, 9);
  const surer = useBeat(SCENE, 10);
  const haikuCost = useBeat(SCENE, 12);
  const sonnetCost = useBeat(SCENE, 13);
  const haiku = data.runs.findIndex((r) => r.model.includes("haiku"));
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="agent" awaited />
      <Title>What the runs show</Title>

      <Rise p={guide} style={{ position: "absolute", left: 96, top: 220, width: 800 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>{"widget_guide {mode: interact} · ## Waiting for a change"}</div>
          <div style={{ fontSize: 34, lineHeight: 1.4 }}>
            <WithPhrase text={GUIDE_LINE} on={guideLit} />
          </div>
          <div style={{ fontSize: 26, color: COLOR.muted, marginTop: 10 }}>sent only when the model calls widget_guide</div>
        </div>
        <Rise p={skip} style={{ marginTop: 16, fontSize: 30, color: COLOR.fault }}>
          {`${data.runs[haiku].model}: no widget_guide call`}
        </Rise>
      </Rise>

      <Rise p={desc} style={{ position: "absolute", left: 960, right: 96, top: 220 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>tools/list · widget_await · description</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.36 }}>{DESC}</div>
        </div>
        <Rise p={no} style={{ marginTop: 16, fontFamily: FONT.mono, fontSize: 30, color: DESC_HAS ? COLOR.call : COLOR.fault }}>
          {`description.includes("${PHRASE}") === ${String(DESC_HAS)}`}
        </Rise>
      </Rise>

      <Rise p={infer} style={{ position: "absolute", left: 96, top: 790, width: 1100 }}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <Label kind="inferred" />
          <span style={{ fontSize: 26, color: COLOR.muted }}>from three runs</span>
        </div>
        <Flow from="tools/list" what="description" who="every model" color={COLOR.call} p={f1} />
        <Flow from="widget_guide" what="guide" who="only a model that calls it" color={COLOR.fault} p={f2} />
        <Rise p={surer} style={{ marginTop: 12, fontSize: 30, fontWeight: 600 }}>
          The description is a surer place for the rule.
        </Rise>
      </Rise>

      <div style={{ position: "absolute", left: 1290, right: 96, top: 800, background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "10px 20px", opacity: haikuCost }}>
        <div style={{ fontSize: 24, color: COLOR.muted }}>summary.json · total_cost_usd</div>
        {data.runs.map((r, i) => (
          <div key={r.run} style={{ display: "flex", justifyContent: "space-between", fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.35, opacity: i === haiku ? 1 : sonnetCost }}>
            <span>{r.model}</span>
            <span style={{ fontWeight: 600 }}>{`$${r.costUsd.toFixed(4)}`}</span>
          </div>
        ))}
      </div>

      <SourceTag>runs/claude-2026-12-03T17-46-30-002Z/agent-mcp.jsonl (tools/list, widget_guide) · summary.json of each run</SourceTag>
    </Ground>
  );
};
