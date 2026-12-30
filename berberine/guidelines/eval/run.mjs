import { readFile } from "node:fs/promises";
import { openGuidelines } from "../src/library.ts";

const DEPTH = 10;
const lines = async (name) => (await readFile(new URL(name, import.meta.url), "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
const [queries, grades] = await Promise.all([lines("queries.jsonl"), lines("grades.jsonl")]);
const gradesOf = new Map(grades.map(({ id, grades: of }) => [id, of]));
const gain = (list) => list.reduce((sum, grade, at) => sum + (2 ** grade - 1) / Math.log2(at + 2), 0);
const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;

function scored(library) {
  return queries.map(({ id, query, kind }) => {
    const graded = gradesOf.get(id);
    const got = library.find(query, {}, DEPTH).map(({ guideline }) => graded[guideline.id]);
    const best = Object.values(graded).sort((one, other) => other - one).slice(0, DEPTH);
    const good = Object.values(graded).filter((grade) => grade >= 2).length;
    return {
      id, kind, order: gain(got.map((grade) => grade ?? 0)) / gain(best), first: (got[0] ?? 0) >= 2 ? 1 : 0, top: got.slice(0, 3).some((grade) => grade >= 2) ? 1 : 0,
      kept: got.filter((grade) => grade >= 2).length / Math.min(DEPTH, good), unknown: got.filter((grade) => grade === undefined).length,
    };
  });
}

const percent = (value) => String(Math.round(value * 100)).padStart(5);
const kinds = [...new Set(queries.map((query) => query.kind))];
console.log("engine".padEnd(18), "order first  top3 found ungraded |", kinds.join(" "));
for (const [name, library] of [["meaning and words", await openGuidelines()], ["words only", await openGuidelines("no-model")]]) {
  if (name !== "words only" && !library.byMeaning) {
    console.log(`${name}: no model file, so this row is left out`);
    continue;
  }
  const rows = scored(library);
  console.log(name.padEnd(18), percent(mean(rows.map((row) => row.order))), percent(mean(rows.map((row) => row.first))), percent(mean(rows.map((row) => row.top))), percent(mean(rows.map((row) => row.kept))), mean(rows.map((row) => row.unknown)).toFixed(1).padStart(8), "|",
    kinds.map((kind) => percent(mean(rows.filter((row) => row.kind === kind).map((row) => row.order)))).join(" "));
}
