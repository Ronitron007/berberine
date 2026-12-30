import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { cacheFolder } from "../src/cache.ts";

const COPIED_WORDS = 7;
const CATEGORIES = ["component-styling", "layout", "typography", "color", "depth", "icons-images", "motion", "states", "controls", "input", "structure", "words", "data", "flow", "access"];
const ALLOWED = {
  category: CATEGORIES,
  strength: ["must", "should", "may"],
  check: ["static", "render", "states", "declared", "judgment"],
  fit: ["part", "page", "platform"],
};

const words = (text) => text.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9.:]+/).map((word) => word.replace(/^[.:]+|[.:]+$/g, "")).filter(Boolean);
const runs = (list) => Array.from({ length: Math.max(0, list.length - COPIED_WORDS + 1) }, (_, at) => list.slice(at, at + COPIED_WORDS).join(" "));

const parts = new Set((await readdir(new URL("../../shell/src/ui/", import.meta.url))).filter((name) => name.endsWith(".tsx")).map((name) => basename(name, ".tsx")));
const passages = new Map(JSON.parse(await readFile(join(cacheFolder(), "passages.json"), "utf8")).map((passage) => [passage.ref, passage]));
const sourceRuns = new Set([...passages.values()].flatMap((passage) => runs(words(passage.text))));

const NOT_PROSE = ["id", "refs", "hig", "m3", "figures", "sources", "aliases"];

function prose(value, field = "") {
  if (typeof value === "string") return [[field, value]];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).filter(([key]) => !NOT_PROSE.includes(key)).flatMap(([key, inner]) => prose(inner, Array.isArray(value) ? field : key));
}

function faultsOf(record, seen) {
  const faults = [];
  if (seen.has(record.id)) faults.push("the id is there twice");
  seen.add(record.id);
  for (const [field, allowed] of Object.entries(ALLOWED)) if (record[field] !== undefined && !allowed.includes(record[field])) faults.push(`${field} is "${record[field]}"`);
  const refs = [...(record.refs ?? []), ...(record.hig ?? []), ...(record.m3 ?? [])];
  if (refs.length === 0) faults.push("no refs");
  for (const ref of [...refs, ...(record.figures ?? [])]) if (!passages.has(ref)) faults.push(`${ref} is no passage`);
  for (const ref of record.figures ?? []) if (passages.get(ref)?.figures.length === 0) faults.push(`${ref} has no picture`);
  for (const part of record.parts ?? []) if (part !== "*" && part !== "page" && !parts.has(part)) faults.push(`${part} is no kit part`);
  for (const [field, text] of prose(record)) {
    const copied = runs(words(text)).find((run) => sourceRuns.has(run));
    if (copied !== undefined) faults.push(`${field} copies the source: "${copied}"`);
  }
  if (words(record.rule ?? "").length > 32) faults.push("the rule is too long");
  return faults;
}

let bad = 0;
for (const file of process.argv.slice(2)) {
  const seen = new Set();
  const lines = (await readFile(file, "utf8")).split("\n").filter(Boolean);
  for (const [at, line] of lines.entries()) {
    let faults;
    let id = `line ${at + 1}`;
    try {
      const record = JSON.parse(line);
      id = record.id;
      faults = faultsOf(record, seen);
    } catch (error) {
      faults = [error.message];
    }
    for (const fault of faults) console.log(`${basename(file)} ${id}: ${fault}`);
    bad += faults.length;
  }
  console.log(`${basename(file)}: ${lines.length} records`);
}
if (bad > 0) {
  console.log(`${bad} faults`);
  process.exitCode = 1;
}
