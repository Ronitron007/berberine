// Scene cursor (script.md): the real cursor of the first run, split in epoch and seq, then records 1 to 8 on a strip.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { Outline } from "../components/Outline";
import data from "../data.json";
import { COLOR, FONT, tint } from "../style";
import { useBeat, usePhrase } from "../timing";

const SCENE = "cursor";

const CURSOR = data.listWidgets.response.result.structuredContent.cursor;
const [EPOCH, SEQ] = CURSOR.split(":");
const SEQ_N = Number(SEQ);

/** The last line of changes(): the records after the cursor. */
const FILTER = { ...data.code.changes, line: data.code.changes.line + 9, lines: [data.code.changes.lines[9].trim()] };

const SLOT_W = 190;
const SLOT_GAP = 16;
const STRIP = { left: 96 + 20, top: 706 };
const slotX = (seq: number) => STRIP.left + (seq - 1) * (SLOT_W + SLOT_GAP);

const BIG = 120;
const CH = BIG * 0.6;

const Slot: React.FC<{ seq: number; p: number; after: number }> = ({ seq, p, after }) => {
  const r = data.records.find((x) => x.seq === seq);
  const concept = r?.kind === "call" ? COLOR.call : COLOR.log;
  const lit = r !== undefined && seq > SEQ_N && after > 0;
  return (
    <Rise p={p} style={{ position: "absolute", left: slotX(seq), top: STRIP.top, width: SLOT_W, height: 150 }}>
      <div
        style={{
          height: "100%",
          boxSizing: "border-box",
          border: r ? `2px solid ${concept}` : `2px dashed ${COLOR.muted}`,
          borderRadius: 8,
          background: lit ? tint(concept, 0.18 * after) : r ? COLOR.panel : "transparent",
          fontFamily: FONT.mono,
          overflow: "hidden",
        }}
      >
        <div style={{ background: r ? concept : "transparent", color: r ? COLOR.panel : COLOR.muted, fontSize: 30, fontWeight: 600, padding: "2px 12px" }}>{seq}</div>
        {r && (
          <div style={{ padding: "6px 12px", fontSize: 24, lineHeight: 1.35 }}>
            <div>{r.kind}</div>
            <div>{r.action}</div>
          </div>
        )}
      </div>
    </Rise>
  );
};

export const Cursor: React.FC = () => {
  const whole = useBeat(SCENE, 0);
  const split = useBeat(SCENE, 1);
  const codeCursor = usePhrase(SCENE, "colon between them", 1);
  const epochLabel = useBeat(SCENE, 2);
  const epochCode = usePhrase(SCENE, "random code", 3);
  const seqLabel = useBeat(SCENE, 4);
  const firstRun = useBeat(SCENE, 5);
  const strip = useBeat(SCENE, 6);
  const mark = usePhrase(SCENE, "after record three", 6);
  const after = useBeat(SCENE, 7);
  const gap = split * 36;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="log" />
      <Title>A cursor marks a place in the log</Title>

      {/* The real cursor, from the widget_list answer of the first run. */}
      <Rise p={whole} style={{ position: "absolute", left: 96, top: 230, fontFamily: FONT.mono, fontSize: BIG, fontWeight: 600, whiteSpace: "pre", display: "flex" }}>
        <span style={{ color: epochLabel > 0 ? COLOR.log : COLOR.ink, background: tint(COLOR.log, 0.18 * epochLabel) }}>{EPOCH}</span>
        <span style={{ margin: `0 ${gap}px`, color: COLOR.muted }}>:</span>
        <span style={{ color: seqLabel > 0 ? COLOR.log : COLOR.ink, background: tint(COLOR.log, 0.18 * seqLabel) }}>{SEQ}</span>
      </Rise>
      <Rise p={epochLabel} style={{ position: "absolute", left: 96, top: 400, width: EPOCH.length * CH, textAlign: "center", fontFamily: FONT.mono, fontSize: 34, color: COLOR.log, fontWeight: 600 }}>
        epoch
      </Rise>
      <Rise p={seqLabel} style={{ position: "absolute", left: 96 + (EPOCH.length + 1) * CH + gap * 2 - 40, top: 400, width: CH + 80, textAlign: "center", fontFamily: FONT.mono, fontSize: 34, color: COLOR.log, fontWeight: 600 }}>
        seq
      </Rise>
      <Rise p={firstRun} style={{ position: "absolute", left: 96, top: 456, fontSize: 26, color: COLOR.muted }}>
        first run · widget_list answer, request id {data.listWidgets.request.id}
      </Rise>

      {/* The two code lines that make the cursor. */}
      <Rise p={epochCode} style={{ position: "absolute", left: 1000, top: 220 }}>
        <CodePanel excerpt={data.code.epoch} lit={[0]} concept="log" />
      </Rise>
      <Rise p={codeCursor} style={{ position: "absolute", left: 800, top: 478 }}>
        <CodePanel excerpt={data.code.cursor} lit={[0]} concept="log" />
      </Rise>

      {/* Records 1 to 8, with the mark of the cursor after record 3. */}
      {[1, 2, 3, 4, 5, 6, 7, 8].map((seq) => (
        <Slot key={seq} seq={seq} p={strip} after={after} />
      ))}
      <Rise p={strip} style={{ position: "absolute", left: slotX(1), top: STRIP.top + 162, width: SLOT_W * 3 + SLOT_GAP * 2, textAlign: "center", fontSize: 26, color: COLOR.muted }}>
        before the run (not in changes.json)
      </Rise>
      <div style={{ opacity: mark }}>
        <div style={{ position: "absolute", left: slotX(4) - SLOT_GAP / 2 - 3, top: STRIP.top - 70, width: 6, height: 240, background: COLOR.log }} />
        <div style={{ position: "absolute", left: slotX(4) - SLOT_GAP / 2 - 260, top: STRIP.top - 76, width: 240, textAlign: "right", fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR.log }}>{CURSOR}</div>
      </div>
      <Rise p={after} style={{ position: "absolute", left: 96, top: STRIP.top + 198 }}>
        <CodePanel excerpt={FILTER} lit={[0]} concept="log" style={{ padding: "8px 18px" }} />
      </Rise>

      <SourceTag p={whole}>run/agent-mcp.jsonl (widget_list answer) · run/changes.json · widgets/src/index.ts @ 03bdb67d2d</SourceTag>
    </Ground>
  );
};
