// Scene change_log (script.md): the change log is a ring of 1000 records in host memory; record 4 field by field; the four kinds.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { JsonPanel } from "../components/Json";
import { Outline } from "../components/Outline";
import { Ticket } from "../components/Pieces";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "change_log";

const sizeLine = data.code.changeLogSize;
const SIZE = Number(sizeLine.lines[0].match(/= ([\d_]+)/)![1].replace(/_/g, ""));
const base = data.code.widgetChangeBase;
const KIND_LINE = base.lines.findIndex((l) => l.includes("kind:"));
const kindExcerpt = { ...base, line: base.line + KIND_LINE, lines: [base.lines[KIND_LINE].trim()] };
const KINDS = [...base.lines[KIND_LINE].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const rec4 = data.records.find((r) => r.seq === 4)!;
const seqs = data.records.map((r) => r.seq);

// The ring: SIZE slots on a circle. The slots of the records of the first run are filled.
const R = { cx: 240, cy: 240, r: 196 };
const Ring: React.FC<{ p: number; mark: number | null }> = ({ p, mark }) => {
  const shown = Math.round(SIZE * p);
  return (
    <svg width={480} height={480} style={{ position: "absolute", left: 0, top: 0 }}>
      {Array.from({ length: shown }, (_, i) => {
        const seq = i + 1;
        const a = (i / SIZE) * 2 * Math.PI - Math.PI / 2;
        const filled = seqs.includes(seq);
        const r0 = R.r - (filled ? 34 : 18);
        const r1 = R.r + (filled ? 34 : 18);
        const color = filled ? (seq === mark ? COLOR.fault : COLOR.log) : COLOR.rule;
        return <line key={i} x1={R.cx + r0 * Math.cos(a)} y1={R.cy + r0 * Math.sin(a)} x2={R.cx + r1 * Math.cos(a)} y2={R.cy + r1 * Math.sin(a)} stroke={color} strokeWidth={filled ? 4 : 1.2} />;
      })}
    </svg>
  );
};

// Gloss of each field, in the order the voice names them.
const GLOSS: [keyof typeof rec4, string][] = [
  ["seq", "sequence number"],
  ["at", "time"],
  ["slug", "slug of the widget"],
  ["kind", "kind"],
  ["by", "by: who wrote"],
  ["action", "the action"],
  ["rev", "state revision"],
];
const KEYS = Object.keys(rec4);
const LINE_H = 30 * 1.38;
const PANEL_TOP = 230;
const FIRST_LINE = PANEL_TOP + 2 + 18 + 26 * 1.3 + 10 + LINE_H; // border, padding, label, gap, "{" line

export const ChangeLog: React.FC = () => {
  const host = useBeat(SCENE, 1);
  const ring = useBeat(SCENE, 2);
  const size = usePhrase(SCENE, "the last one thousand records", 2);
  const recDef = useBeat(SCENE, 3);
  const panel = useBeat(SCENE, 4);
  const pSeq = usePhrase(SCENE, "a sequence number", 5) > 0;
  const pAt = usePhrase(SCENE, "a time", 5) > 0;
  const pSlug = usePhrase(SCENE, "the slug of the widget", 5) > 0;
  const pKind = usePhrase(SCENE, "and the kind", 5) > 0;
  const pBy = usePhrase(SCENE, "the name by", 6) > 0;
  const pAction = usePhrase(SCENE, "the action", 6) > 0;
  const pRev = usePhrase(SCENE, "the state revision", 6) > 0;
  const in56 = useBetween(SCENE, 5, 7);
  const kinds = useBeat(SCENE, 7);
  const kAdded = usePhrase(SCENE, "added", 7) > 0;
  const kRemoved = usePhrase(SCENE, "removed", 7) > 0;
  const kState = usePhrase(SCENE, "state", 7) > 0;
  const kProgram = usePhrase(SCENE, "program", 7) > 0;
  const stateRec = useBetween(SCENE, 8, 9);
  const next = useBeat(SCENE, 9);
  const in7 = useBetween(SCENE, 7, 8);

  const field: string | null = !in56
    ? stateRec
      ? "kind"
      : next > 0
        ? "seq"
        : null
    : pRev
      ? "rev"
      : pAction
        ? "action"
        : pBy
          ? "by"
          : pKind
            ? "kind"
            : pSlug
              ? "slug"
              : pAt
                ? "at"
                : pSeq
                  ? "seq"
                  : null;
  const kindLit = in7 ? (kProgram ? "program" : kState ? "state" : kRemoved ? "removed" : kAdded ? "added" : null) : stateRec ? "state" : null;
  const gloss = in56 && field ? GLOSS.find(([k]) => k === field) : null;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="log" />
      <Title>The change log</Title>

      <Rise p={host} style={{ position: "absolute", left: 96, top: 214, width: 470, fontSize: 30, color: COLOR.host }}>
        in the memory of the <span style={{ fontWeight: 600 }}>widget host</span>
      </Rise>
      <div style={{ position: "absolute", left: 190, top: 286, width: 480, height: 480, opacity: ring }}>
        <Ring p={ring} mark={panel > 0 ? 4 : null} />
        <div style={{ position: "absolute", left: 250, top: -34, fontFamily: FONT.mono, fontSize: 24, color: COLOR.log, opacity: panel, whiteSpace: "nowrap" }}>seq {seqs[0]}–{seqs[seqs.length - 1]}</div>
        <div style={{ position: "absolute", left: 0, width: 480, top: 180, textAlign: "center" }}>
          <div style={{ fontFamily: FONT.mono, fontSize: 54, fontWeight: 600, color: COLOR.log, opacity: size }}>{SIZE}</div>
          <div style={{ fontSize: 30, opacity: size }}>records, all widgets</div>
        </div>
      </div>
      <Rise p={size} style={{ position: "absolute", left: 96, top: 780 }}>
        <CodePanel excerpt={sizeLine} concept="log" lit={[0]} />
      </Rise>

      <Rise p={recDef * (1 - panel)} style={{ position: "absolute", left: 820, top: 214, fontSize: 34 }}>
        <span style={{ fontWeight: 600, color: COLOR.log }}>record</span> = one line of the change log
      </Rise>

      <Rise p={panel} style={{ position: "absolute", left: 820, top: PANEL_TOP }}>
        <JsonPanel label="run/changes.json · record 4" value={rec4} lit={field ? [field] : []} concept="log" />
      </Rise>
      {gloss && (
        <div style={{ position: "absolute", left: 1330, top: FIRST_LINE + KEYS.indexOf(gloss[0]) * LINE_H - 2, fontSize: 30, fontWeight: 600, color: COLOR.log, whiteSpace: "nowrap" }}>← {gloss[1]}</div>
      )}

      <Rise p={kinds} style={{ position: "absolute", left: 820, top: 690 }}>
        <CodePanel excerpt={kindExcerpt} concept="log" lit={kindLit ? [0] : []} label={`${base.file} @ ${base.commit} · line ${kindExcerpt.line} · before this work`} />
        <div style={{ display: "flex", gap: 16, marginTop: 14 }}>
          {KINDS.map((k) => (
            <div key={k} style={{ fontFamily: FONT.mono, fontSize: 30, padding: "4px 16px", borderRadius: 6, border: `3px solid ${kindLit === k ? COLOR.log : COLOR.rule}`, background: kindLit === k ? tint(COLOR.log) : COLOR.panel }}>{k}</div>
          ))}
        </div>
      </Rise>

      <Rise p={next} style={{ position: "absolute", left: 820, top: 950, display: "flex", gap: 14 }}>
        {data.records.map((r) => (
          <Ticket key={r.seq} record={{ seq: r.seq, kind: r.kind }} />
        ))}
      </Rise>

      <SourceTag>run/changes.json · deepwidgets/widgets/src/index.ts ({sizeLine.commit}: line {sizeLine.line}; {base.commit}: WidgetChange)</SourceTag>
    </Ground>
  );
};
