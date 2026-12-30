import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { CORE_PARTS, judgeSkins, parseSkinRound, parseSkinSheet, sumSkins } from "../src/skin-score.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { before: { type: "string" }, missing: { type: "boolean", default: false } } });
const sheetText = await readFile(new URL("../data/skin-sheet.jsonl", import.meta.url), "utf8");
const sheet = parseSkinSheet(sheetText);
const hash = createHash("sha256").update(sheetText).digest("hex").slice(0, 12);
const kit = new Set(["page", ...(await readdir(new URL("../../shell/src/ui/", import.meta.url))).filter((file) => file.endsWith(".tsx")).map((file) => file.slice(0, -4))]);

const [roundFile] = positionals;
if (roundFile === undefined) {
  console.log(`node scripts/skin-score.mjs <round.jsonl> [--before <round.jsonl>] [--missing]\nThe first line of a round is {"sheet":"${hash}","covers":["button"]}`);
  process.exit(0);
}

async function readRound(file) {
  const round = parseSkinRound(await readFile(file, "utf8"));
  if (round.sheet !== hash) throw new Error(`${file} answers the sheet ${round.sheet}, and this sheet is ${hash}`);
  const strange = round.covers.filter((part) => !kit.has(part));
  if (strange.length > 0) throw new Error(`${file} covers parts that the library does not have: ${strange.join(", ")}`);
  return round;
}

const round = await readRound(roundFile);
const old = values.before === undefined ? undefined : await readRound(values.before);
const dropped = old?.covers.filter((part) => !round.covers.includes(part)) ?? [];
if (dropped.length > 0) throw new Error(`This round no longer covers ${dropped.join(", ")}, so the two scores do not compare`);

const judged = judgeSkins(sheet, round);
const before = old && sumSkins(judgeSkins(sheet, old));
const uncovered = CORE_PARTS.filter((part) => !round.covers.includes(part));

console.log(`sheet ${hash}`);
if (old) console.log(`before, the framework covered ${old.covers.length} parts: ${old.covers.join(", ")}`);
console.log(`the framework covers ${round.covers.length} parts: ${round.covers.join(", ")}`);
if (uncovered.length > 0) console.log(`this is a trial, because the framework does not cover ${uncovered.join(", ")}`);
console.table(
  Object.fromEntries(
    sumSkins(judged).map(({ name, percent, rules, guaranteed, expressed, cannot, heldByPart, noPart, noAnswer }, at) => [
      name,
      { score: `${percent}%`, ...(before && { before: `${before[at].percent}%` }), rules, guaranteed, expressed, cannot, "held by the part": heldByPart, "no part covered": noPart, "no answer": noAnswer },
    ]),
  ),
);

if (values.missing) {
  const levels = ["first", "next", "later", "other-look"];
  const open = judged.filter(({ points }) => points < 1).sort((a, b) => levels.indexOf(a.test.level) - levels.indexOf(b.test.level));
  for (const { test, outcome, parts } of open) console.log(`${test.level}  ${test.holds}  ${outcome}  ${test.id}  (${parts.join(", ") || "no part covered"})  ${test.must}`);
}
