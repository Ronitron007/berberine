// Scene the_experiment (script.md): the experiment branch, a check, the mutant of turn.await, and the four findings of the review.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import { Table } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "the_experiment";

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

const plain = (md: string) => md.replace(/\*\*|`/g, "");

const BASE = data.code.widgetChangeBase.commit;
/** Oldest first: base, then the three commits of the branch. */
const COMMITS = [{ hash: BASE, subject: "base of the experiment branch" }, ...[...data.commits].reverse().map((c) => ({ hash: c.slice(0, 10), subject: c.slice(11) }))];

const CHECK: Excerpt = { ...data.code.checkWriteBefore, lines: wrapLine(data.code.checkWriteBefore.lines[0], 92) };
const UNIT = plain(data.planAwait[0]);
const [MUTANT_A, MUTANT_B] = (() => {
  const t = plain(data.planAwait[3]);
  const i = t.indexOf(" Then ");
  return [t.slice(0, i), t.slice(i + 1)];
})();
const FINDINGS = data.spec.review.map((r) => {
  const t = plain(r[0]);
  const i = t.indexOf(": ");
  return [t.slice(0, i), t.slice(i + 2)];
});

const ROW_Y = 300;
const ROW_H = 58;

export const TheExperiment: React.FC = () => {
  const status = useBeat(SCENE, 0);
  const branch = usePhrase(SCENE, "experiment branch", 1);
  const three = usePhrase(SCENE, "three commits", 1);
  const first = useBetween(SCENE, 2, 4);
  const check = useBeat(SCENE, 3);
  const checkDef = useBeat(SCENE, 4);
  const plan = useBeat(SCENE, 5);
  const mutantDef = useBeat(SCENE, 6);
  const mustFail = useBeat(SCENE, 7);
  const example = useBeat(SCENE, 8);
  const mutant = useBeat(SCENE, 9);
  const fails = useBeat(SCENE, 10);
  const review = useBeat(SCENE, 11);
  const four = useBeat(SCENE, 12);

  const ps = [branch, three, three, three];

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="gap" awaited />
      <Title>The experiment: three commits, checks, mutants</Title>

      <Rise p={status} style={{ position: "absolute", left: 96, top: 214, fontSize: 30, color: COLOR.muted, width: 1728 }}>
        spec turn_delivery · status: <span style={{ color: COLOR.ink }}>{plain(data.spec.status)}</span>
      </Rise>

      {/* The git graph, oldest at the top. */}
      <div style={{ position: "absolute", left: 129, top: ROW_Y + 20, width: 4, height: ROW_H * 3 * three, background: COLOR.ink }} />
      {COMMITS.map((c, i) => {
        const lit = first && i === 1;
        return (
          <Rise key={c.hash} p={ps[i]} style={{ position: "absolute", left: 112, top: ROW_Y + i * ROW_H, display: "flex", alignItems: "center", gap: 22, fontFamily: FONT.mono, fontSize: 30 }}>
            <div style={{ width: 34, height: 34, borderRadius: 17, background: i === 0 ? COLOR.panel : COLOR.mcp, border: `4px solid ${i === 0 ? COLOR.muted : COLOR.mcp}`, boxSizing: "border-box" }} />
            <span style={{ fontWeight: 600, color: i === 0 ? COLOR.muted : COLOR.mcp }}>{c.hash}</span>
            <span style={{ background: lit ? tint(COLOR.mcp) : "transparent", boxShadow: lit ? `inset 3px 0 0 ${COLOR.mcp}` : "none", padding: "0 8px", color: i === 0 ? COLOR.muted : COLOR.ink, fontFamily: i === 0 ? FONT.sans : FONT.mono }}>{c.subject}</span>
          </Rise>
        );
      })}

      {/* Phase 1: one check, then the mutant that it must catch. */}
      <div style={{ opacity: 1 - review }}>
        <Rise p={check} style={{ position: "absolute", left: 96, top: 560, width: 1728 }}>
          <CodePanel excerpt={CHECK} lit={CHECK.lines.map((_, i) => i)} concept={fails > 0 ? "fault" : "call"} label={`a check · ${CHECK.file} @ ${CHECK.commit} · line ${CHECK.line}`} />
        </Rise>
        <Rise p={checkDef} style={{ position: "absolute", left: 96, top: 768, fontSize: 30 }}>
          check = a script that starts a widget host, runs a case, and fails on a wrong result
          {fails > 0 && <span style={{ color: COLOR.fault, fontWeight: 600, opacity: fails }}>   → this check fails on the mutant</span>}
        </Rise>
        <Rise p={plan} style={{ position: "absolute", left: 96, top: 826, width: 1728 }}>
          <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.fault}`, borderRadius: 10, padding: "12px 22px" }}>
            <div style={{ fontSize: 26, color: COLOR.muted, marginBottom: 6 }}>
              plan · unit {UNIT} · column mutant
              <span style={{ color: COLOR.fault, opacity: mutantDef }}>   mutant = a small wrong change to the code</span>
              <span style={{ color: COLOR.call, opacity: mustFail }}>; a good check must fail on it</span>
            </div>
            <div style={{ fontSize: 30, lineHeight: 1.35, opacity: example }}>
              <span style={{ background: tint(COLOR.fault, 0.18 * mutant) }}>{MUTANT_A}</span> <span style={{ background: tint(COLOR.fault, 0.18 * fails), opacity: fails }}>{MUTANT_B}</span>
            </div>
          </div>
        </Rise>
      </div>

      {/* Phase 2: the independent review and its four findings. */}
      <Rise p={review} style={{ position: "absolute", left: 96, top: 570, fontSize: 30 }}>
        An independent reviewer ran the branch and tried to break it.
      </Rise>
      <Rise p={four} style={{ position: "absolute", left: 96, top: 630, width: 1728 }}>
        <Table head={["finding", "what broke"]} rows={FINDINGS} mono={[0]} widths={[460, 1268]} concept="fault" />
      </Rise>

      <SourceTag p={status}>git log f0f0b7f3f5..03bdb67d2d · tools/widgets-mcp.mjs · docs/plans (turn.await) · docs/specs/widget-turn-delivery.md</SourceTag>
    </Ground>
  );
};
