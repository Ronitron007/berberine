// Scene the_by_field (script.md): a table of the doors that set `by`, then real record 4 with by "user", written by a script.
import React from "react";
import { Audio, staticFile } from "remotion";
import { Ground, Rise, SourceTag, Title } from "../components/Basics";
import { CodePanel } from "../components/Code";
import { JsonPanel } from "../components/Json";
import { Outline } from "../components/Outline";
import { Table } from "../components/Pieces";
import data from "../data.json";
import { COLOR } from "../style";
import { useBeat, useBetween, usePhrase } from "../timing";

const SCENE = "the_by_field";

/** The part of a real code line that sets the writer. */
const part = (line: string, re: RegExp): string => line.match(re)?.[0] ?? line.trim();

const ROWS: string[][] = [
  ["page route", part(data.code.pageRouteCaller.lines[0], /caller: '\w+'/), "user"],
  ["MCP", part(data.code.mcpCaller.lines[0], /caller: agentId/), "the agent id"],
  ["host code", data.code.pluginBy.lines[0], "plugin:<name>"],
  ["widget host", data.code.hostAdded.lines[0], "host"],
];

/** Split a code line at its last space before `max`, with an indent for the rest. */
const wrap = (text: string, max: number): string[] => {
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

const RECORD = data.records.find((r) => r.seq === 4)!;
const ROUTE = { file: "", commit: "", line: 0, lines: [`${data.pageCall.method} ${data.pageCall.path}`] };
const PERSON = data.code.personScript;
const SCRIPT = {
  ...PERSON,
  line: PERSON.line + 10,
  lines: wrap(PERSON.lines[10].trim(), 56),
};

export const TheByField: React.FC = () => {
  const record = useBeat(SCENE, 0);
  const head = useBeat(SCENE, 2);
  const r1 = useBeat(SCENE, 3);
  const r2 = useBeat(SCENE, 4);
  const r3 = useBeat(SCENE, 5);
  const own = useBeat(SCENE, 6);
  const r4 = useBeat(SCENE, 7);
  const route = useBeat(SCENE, 8);
  const script = useBeat(SCENE, 10);
  const sayUser = usePhrase(SCENE, "say user too", 11);

  const shown = r4 > 0 ? 4 : r3 > 0 ? 3 : r2 > 0 ? 2 : r1 > 0 ? 1 : 0;
  const lit = [
    useBetween(SCENE, 3, 4),
    useBetween(SCENE, 4, 5),
    useBetween(SCENE, 5, 7),
    useBetween(SCENE, 7, 8),
    useBetween(SCENE, 9, 10),
  ];
  const litRow = lit[0] || lit[4] ? 0 : lit[1] ? 1 : lit[2] ? 2 : lit[3] ? 3 : undefined;

  return (
    <Ground>
      <Audio src={staticFile(`audio/${SCENE}.wav`)} />
      <Outline lit="log" />
      <Title>The field by names a door, not a person</Title>

      <Rise p={head} style={{ position: "absolute", left: 96, top: 210, width: 1150 }}>
        <Table
          head={["door", "code that sets by", "by"]}
          rows={ROWS}
          shown={shown}
          mono={[1, 2]}
          widths={[250, 610, 290]}
          lit={litRow}
          concept={litRow === 0 ? "page" : litRow === 1 ? "agent" : "host"}
        />
      </Rise>
      <Rise p={own} style={{ position: "absolute", left: 96, top: 604, fontSize: 30, color: COLOR.host }}>
        options.by: host code can name its own writer
      </Rise>

      <Rise p={record} style={{ position: "absolute", left: 1290, top: 210, width: 534 }}>
        <JsonPanel label="run/changes.json · record 4" value={RECORD} lit={["by"]} concept="page" />
      </Rise>

      <Rise p={route} style={{ position: "absolute", left: 96, top: 700 }}>
        <CodePanel excerpt={ROUTE} lit={[0]} concept="page" label="page route of the review widget (first run)" />
      </Rise>

      <Rise p={script} style={{ position: "absolute", left: 760, top: 700, width: 1064 }}>
        <CodePanel excerpt={SCRIPT} concept="page" lit={sayUser > 0 ? [] : SCRIPT.lines.map((_, i) => i)} label={`the person was a script: ${PERSON.file} · function person, line ${SCRIPT.line}`} />
      </Rise>

      <SourceTag p={record}>widgets/src/index.ts:1773,821,2024 · mcp/src/index.ts:1117 @ 03bdb67d2d · run/changes.json · run-experiment.mjs</SourceTag>
    </Ground>
  );
};
