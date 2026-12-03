// Scene the_page_route (script.md): the real HTTP call of the page, the submit code, and the answer with rev 3.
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

const SCENE = "the_page_route";

const call = data.pageCall;
const slug = call.path.split("/")[3];
const [pathHead, pathTail] = call.path.split(`/${slug}/`);

// The submit block of the review actions: lines 8..17 of the excerpt, with the common two-space indent removed.
const FROM = 8;
const ra = data.code.reviewActions;
const submitCode = { ...ra, line: ra.line + FROM, lines: ra.lines.slice(FROM, 18).map((l) => l.replace(/^ {2}/, "")) };
const L_NAME = 1;
const L_W1 = 5;
const L_WAIT = 6;
const L_W2 = 7;

const writes = data.records.filter((r) => r.kind === "state");

const Mark: React.FC<{ on: boolean; children: React.ReactNode }> = ({ on, children }) => (
  <span style={{ background: on ? tint(COLOR.page) : "transparent", boxShadow: on ? `inset 0 -3px 0 ${COLOR.page}` : "none" }}>{children}</span>
);

export const ThePageRoute: React.FC = () => {
  const card = useBeat(SCENE, 1);
  const slugOn = useBetween(SCENE, 2, 4);
  const slugDef = useBeat(SCENE, 3);
  const bodyOn = useBetween(SCENE, 4, 6);
  const actionOn = useBetween(SCENE, 5, 6);
  const code = useBeat(SCENE, 6);
  const codeOut = useBeat(SCENE, 10);
  const answer = useBeat(SCENE, 10);
  const revDef = useBeat(SCENE, 11);
  const pageKnows = useBeat(SCENE, 12);
  const agentNot = useBeat(SCENE, 13);

  const tWait = usePhrase(SCENE, "waits three hundred milliseconds", 9) > 0;
  const tW2 = usePhrase(SCENE, "the second write marks", 9) > 0;
  const in6 = useBetween(SCENE, 6, 7);
  const in7 = useBetween(SCENE, 7, 8);
  const in8 = useBetween(SCENE, 8, 9);
  const in9 = useBetween(SCENE, 9, 10);
  const lit: number[] = in6
    ? [L_NAME]
    : in7
      ? [L_W1, L_W2]
      : in8
        ? [L_W1]
        : in9
          ? tW2
            ? [L_W2]
            : tWait
              ? [L_WAIT]
              : []
          : [];

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="page" />
      <Title>The page calls the widget host</Title>

      <Rise p={card} style={{ position: "absolute", left: 96, top: 220 }}>
        <div style={{ background: COLOR.panel, border: `2px solid ${COLOR.ink}`, borderRadius: 10, padding: "16px 24px" }}>
          <div style={{ fontSize: 24, color: COLOR.muted, marginBottom: 8 }}>HTTP request of the page · status {call.status}</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre" }}>
            <span style={{ fontWeight: 600, color: COLOR.page }}>{call.method}</span> {pathHead}/<Mark on={slugOn}>{slug}</Mark>/{pathTail}
          </div>
          <div style={{ fontFamily: FONT.mono, fontSize: 30, lineHeight: 1.38, whiteSpace: "pre", marginTop: 6 }}>
            <Mark on={bodyOn && !actionOn}>
              {"{"}
              <Mark on={actionOn}>"action": {JSON.stringify(call.body.action)}</Mark>, "args": {"{"}
              <Mark on={actionOn}>"choice": {JSON.stringify(call.body.args.choice)}</Mark>
              {"}}"}
            </Mark>
          </div>
        </div>
      </Rise>

      <Rise p={slugDef} style={{ position: "absolute", left: 1010, top: 236, width: 814, fontSize: 34 }}>
        <span style={{ fontFamily: FONT.mono, fontWeight: 600, color: COLOR.page }}>slug</span> = the short name of a widget
        <div style={{ fontFamily: FONT.mono, fontSize: 30, color: COLOR.muted, marginTop: 6 }}>here: {JSON.stringify(slug)}</div>
      </Rise>

      <Rise p={code * (1 - codeOut)} style={{ position: "absolute", left: 96, top: 440 }}>
        <CodePanel excerpt={submitCode} lit={lit} concept="host" label={`${ra.file} · line ${submitCode.line} · the action submit`} />
      </Rise>

      <Rise p={answer} style={{ position: "absolute", left: 96, top: 440 }}>
        <JsonPanel label={`answer to the page (HTTP ${call.status})`} value={call.answer} lit={["rev"]} concept="host" />
      </Rise>

      <Rise p={revDef} style={{ position: "absolute", left: 900, top: 450, width: 924 }}>
        <div style={{ fontSize: 34 }}>
          <span style={{ fontFamily: FONT.mono, fontWeight: 600, color: COLOR.host }}>rev</span> = revision: a number that grows by one at each write of state
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 20 }}>
          {writes.map((r) => (
            <div key={r.seq} style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <Ticket record={r} />
              <span style={{ fontFamily: FONT.mono, fontSize: 30, fontWeight: 600, color: COLOR.host, background: r.rev === call.answer.rev ? tint(COLOR.host) : "transparent", padding: "0 8px" }}>
                rev {r.rev}
              </span>
            </div>
          ))}
        </div>
      </Rise>

      <Rise p={pageKnows} style={{ position: "absolute", left: 900, top: 820, display: "flex", gap: 24 }}>
        <div style={{ border: `3px solid ${COLOR.page}`, background: tint(COLOR.page, 0.12), borderRadius: 12, padding: "14px 24px", fontSize: 34 }}>
          page: <span style={{ fontFamily: FONT.mono }}>rev {call.answer.rev}</span>
        </div>
        <div style={{ opacity: agentNot, border: `3px solid ${COLOR.agent}`, background: tint(COLOR.agent, 0.12), borderRadius: 12, padding: "14px 24px", fontSize: 34 }}>
          agent: <span style={{ color: COLOR.fault, fontWeight: 600 }}>?</span>
        </div>
      </Rise>

      <SourceTag>run-experiment.mjs:292 (request) · run/events.jsonl (answer) · widget/src/index.ts (actions) · run/changes.json</SourceTag>
    </Ground>
  );
};
