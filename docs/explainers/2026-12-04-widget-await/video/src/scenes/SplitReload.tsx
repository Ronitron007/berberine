// Scene split_reload (script.md): the proof that split a reload by hand, the real reload code, and the rule in and out.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, Concept, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "split_reload";

type Excerpt = { file: string; commit: string; line: number; lines: string[] };

/** Real code lines that wrap inside a panel. `from` is the first index of `lines` to show. */
const WrapCode: React.FC<{ excerpt: Excerpt; from?: number; to?: number; lit?: number[]; concept?: Concept; label?: string }> = ({ excerpt, from = 0, to, lit = [], concept = "host", label }) => (
  <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
    <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>{label ?? `${excerpt.file} @ ${excerpt.commit} · line ${excerpt.line + from}`}</div>
    {excerpt.lines.slice(from, to).map((t, k) => {
      const i = k + from;
      const on = lit.includes(i);
      return (
        <div key={i} style={{ display: "flex", fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, background: on ? tint(COLOR[concept]) : "transparent", boxShadow: on ? `inset 3px 0 0 ${COLOR[concept]}` : "none" }}>
          <span style={{ width: 90, flex: "0 0 90px", color: COLOR.muted }}>{excerpt.line + i}</span>
          <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{t}</span>
        </div>
      );
    })}
  </div>
);

const proof = data.code.checkReloadByHand;
const entryEnd = data.code.entryEnd;
const promote = data.code.promote;
const LOG_REMOVED = entryEnd.lines.findIndex((l) => l.includes("logChange") && l.includes("removed"));
const PROMOTE_CALL = entryEnd.lines.findIndex((l) => l.trim().startsWith("promote("));
const START = promote.lines.findIndex((l) => l.includes("start("));

const VERIFIER = data.spec.review.find((r) => r[0].includes("split_reload"))![1].replace(/`/g, "").split(/(?<=\.)\s+/).find((t) => t.startsWith("A verifier"))!;

const prTitle = (n: "242" | "243") => data.prs[n].title.replace(/\s*\[skip ci\]$/, "");
const commit = (sha: string) => {
  const c = data.commits.find((x) => x.startsWith(sha))!;
  return { sha: c.slice(0, 10), title: c.slice(11) };
};

const HistoryCard: React.FC<{ id: string; title: string; when?: string; concept: Concept; p: number; struck?: boolean }> = ({ id, title, when, concept, p, struck }) => (
  <Rise p={p} style={{ flex: 1 }}>
    <div style={{ background: COLOR.panel, border: `3px solid ${COLOR[concept]}`, borderRadius: 10, padding: "14px 20px", height: 190, boxSizing: "border-box" }}>
      <div style={{ fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR[concept] }}>
        {id}
        {when && <span style={{ fontSize: 24, color: COLOR.muted, fontWeight: 400 }}>{`  ${when}`}</span>}
      </div>
      <div style={{ fontSize: 30, lineHeight: 1.3, marginTop: 6 }}>{title}</div>
    </div>
  </Rise>
);

const History: React.FC = () => {
  const p = useBeat(SCENE, 7);
  const spec = usePhrase(SCENE, "in the spec", 7);
  const code = usePhrase(SCENE, "in the code", 7);
  const out = useBeat(SCENE, 9);
  const c1 = commit("c24c3dc7a0");
  const c2 = commit("03bdb67d2d");
  const rowHead = (t: string) => <div style={{ width: 150, flex: "0 0 150px", fontSize: 30, fontWeight: 600, paddingTop: 16 }}>{t}</div>;
  return (
    <Rise p={p} style={{ position: "absolute", left: 96, right: 96, top: 220 }}>
      <div style={{ display: "flex", gap: 24, fontSize: 26, color: COLOR.muted, marginBottom: 10, paddingLeft: 174 }}>
        <div style={{ flex: 1 }}>rule in</div>
        <div style={{ flex: 1, opacity: out }}>rule out</div>
      </div>
      <div style={{ display: "flex", gap: 24, marginBottom: 20 }}>
        {rowHead("spec")}
        <HistoryCard id={`PR #${data.prs["242"].number}`} when={data.prs["242"].mergedAt.replace("T", " ").slice(0, 16)} title={prTitle("242")} concept="call" p={spec} />
        <HistoryCard id={`PR #${data.prs["243"].number}`} when={data.prs["243"].mergedAt.replace("T", " ").slice(0, 16)} title={prTitle("243")} concept="fault" p={out} />
      </div>
      <div style={{ display: "flex", gap: 24 }}>
        {rowHead("code")}
        <HistoryCard id={c1.sha} title={c1.title} concept="call" p={code} />
        <HistoryCard id={c2.sha} title={c2.title} concept="fault" p={out} />
      </div>
    </Rise>
  );
};

export const SplitReload: React.FC = () => {
  const proofIn = useBeat(SCENE, 1);
  const byHand = useBeat(SCENE, 3) > 0;
  const codeIn = useBeat(SCENE, 5);
  const historyIn = useBeat(SCENE, 7);
  const both = useBeat(SCENE, 6);
  const verifier = useBeat(SCENE, 8);
  const ruleNow = useBeat(SCENE, 10);
  const noFlow = useBeat(SCENE, 4);
  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>A reload, split by hand</Title>

      <Rise p={proofIn * (1 - codeIn)} style={{ position: "absolute", left: 96, right: 96, top: 230 }}>
        <WrapCode excerpt={proof} label={`the reviewer's proof · ${proof.file} @ ${proof.commit} · line ${proof.line}`} lit={byHand ? [0, 1] : []} concept="fault" />
        <div style={{ display: "flex", gap: 30, marginTop: 30, alignItems: "center", opacity: useBeat(SCENE, 3) }}>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, padding: "6px 16px", border: `3px solid ${COLOR.fault}`, borderRadius: 8 }}>dispose()</div>
          <div style={{ fontSize: 30, color: COLOR.muted }}>then, later</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, padding: "6px 16px", border: `3px solid ${COLOR.fault}`, borderRadius: 8 }}>ctx.plugin(…)</div>
          <div style={{ fontSize: 34, color: COLOR.fault, fontWeight: 600, opacity: noFlow }}>No product flow does this.</div>
        </div>
      </Rise>

      <Rise p={codeIn * (1 - historyIn)} style={{ position: "absolute", left: 96, right: 96, top: 220 }}>
        <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 8 }}>a real reload · entry.end, then promote, with no await between</div>
        <WrapCode excerpt={entryEnd} from={11} lit={[LOG_REMOVED, PROMOTE_CALL]} concept="log" />
        <div style={{ height: 16 }} />
        <WrapCode excerpt={promote} lit={[START]} concept="call" />
        <div style={{ display: "flex", gap: 20, alignItems: "center", marginTop: 18, opacity: both }}>
          <div style={{ fontSize: 30 }}>one result has both:</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, padding: "4px 14px", border: `3px solid ${COLOR.log}`, borderRadius: 6 }}>removed</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, padding: "4px 14px", border: `3px solid ${COLOR.log}`, borderRadius: 6 }}>added</div>
          <div style={{ fontSize: 26, color: COLOR.muted }}>(added is logged inside start)</div>
        </div>
      </Rise>

      <History />

      <Rise p={verifier} style={{ position: "absolute", left: 96, right: 96, top: 720 }}>
        <div style={{ fontSize: 34 }}>{VERIFIER}</div>
      </Rise>

      <Rise p={ruleNow} style={{ position: "absolute", left: 96, right: 96, top: 820 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "14px 22px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 6 }}>spec turn_delivery now</div>
          <div style={{ fontSize: 34, lineHeight: 1.3 }}>{data.spec.ruleReload.replace(/^-\s*/, "").replace(/`/g, "").split(/(?<=\.)\s+/)[0]}</div>
        </div>
      </Rise>

      <SourceTag>tools/widgets-mcp.mjs, widgets/src/index.ts @ 03bdb67d2d · git log · PRs #242, #243 · specs/widget-turn-delivery.md</SourceTag>
    </Ground>
  );
};
