import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheFolder } from "../src/cache.ts";

const DATA = new URL("../data/", import.meta.url);
const TIER_POINTS = { both: 3, apple: 0, material: 0 };
const STRENGTH_ORDER = ["must", "should", "may"];

const lines = async (name) => {
  const file = new URL(name, DATA);
  if (!existsSync(file)) return [];
  return (await readFile(file, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
};
const by = (list, key) => new Map(list.map((item) => [item[key], item]));

const [apple, material, common, links, ranks, asks] = await Promise.all(["sources/apple.jsonl", "sources/material.jsonl", "sources/common.jsonl", "links.jsonl", "ranks.jsonl", "asks.jsonl"].map(lines));
const passages = by(JSON.parse(await readFile(join(cacheFolder(), "passages.json"), "utf8")), "ref");
const single = by([...apple, ...material], "id");
const covers = by(links, "both");
const rank = by(ranks, "id");
const ask = by(asks, "id");
const covered = new Set(links.flatMap((link) => link.covers));

const pages = (refs) => [...new Map(refs.map((ref) => passages.get(ref)).map((passage) => [passage.url, { guide: passage.guide === "hig" ? "apple" : "material", page: passage.page, url: passage.url }])).values()];
const pictures = (refs) => [...new Map(refs.flatMap((ref) => (passages.get(ref)?.figures ?? []).map((figure) => [figure.url, {
  guide: ref.startsWith("hig:") ? "apple" : "material", type: figure.type, url: figure.url,
  ...(figure.dark && { dark: figure.dark }), ...(figure.poster && { poster: figure.poster }), ...(figure.verdict && { verdict: figure.verdict }),
  from: passages.get(ref).url,
}]))).values()];
const strongest = (records) => STRENGTH_ORDER.find((strength) => records.some((record) => record.strength === strength)) ?? "should";
const most = (values) => values.length === 0 ? undefined : [...new Set(values)].sort((a, b) => values.filter((value) => value === b).length - values.filter((value) => value === a).length)[0];

function placed(record) {
  const judged = rank.get(record.id);
  const words = ask.get(record.id)?.asks;
  if (judged === undefined) return { ...record, ...(words && { asks: words }) };
  const points = TIER_POINTS[record.tier] + judged.look + judged.use + (record.strength === "must" ? 1 : 0) - judged.cost;
  return { ...record, ...(words && { asks: words }), lives_in: judged.lives_in, look: judged.look, use: judged.use, cost: judged.cost, points, level: judged.level, level_why: judged.why };
}

const shared = common.map((record) => {
  const aliases = covers.get(record.id)?.covers ?? [];
  const members = aliases.map((id) => single.get(id));
  return placed({
    id: record.id, tier: "both", rule: record.rule, why: members.map((member) => member.why).find(Boolean) ?? "",
    category: record.category, also: [...new Set(members.flatMap((member) => [member.category, ...member.also]))].filter((name) => name !== record.category),
    topic: record.topic, parts: record.parts, agreement: record.agreement, apple_says: record.hig_says, material_says: record.m3_says,
    pick: record.pick, pick_why: record.pick_why,
    numbers: members.flatMap((member) => member.numbers.map((number) => ({ guide: member.id.startsWith("hig.") ? "apple" : "material", ...number }))),
    strength: strongest(members), check: most(members.map((member) => member.check)) ?? "judgment", fit: most(members.map((member) => member.fit)) ?? "part",
    aliases, sources: pages([...record.hig, ...record.m3]), figures: pictures([...new Set([...record.figures, ...members.flatMap((member) => member.figures)])]),
  });
});
const alone = [...apple, ...material].filter((record) => !covered.has(record.id)).map((record) => {
  const tier = record.id.startsWith("hig.") ? "apple" : "material";
  return placed({
    id: record.id, tier, rule: record.rule, why: record.why, category: record.category, also: record.also, topic: record.topic, parts: record.parts,
    numbers: record.numbers.map((number) => ({ guide: tier, ...number })), strength: record.strength, check: record.check, fit: record.fit,
    ...(record.note && { note: record.note }), aliases: [], sources: pages(record.refs), figures: pictures(record.figures),
  });
});

const LEVELS = ["first", "next", "later", "not-for-us"];
const records = [...shared, ...alone].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (b.points ?? 0) - (a.points ?? 0));
const ids = new Set(records.map((record) => record.id));
const strangers = [...rank.keys(), ...ask.keys()].filter((id) => !ids.has(id));
if (strangers.length > 0) throw new Error(`no such guideline: ${strangers.slice(0, 5).join(", ")}`);
await writeFile(new URL("guidelines.jsonl", DATA), records.map((record) => JSON.stringify(record)).join("\n") + "\n");
const count = (key) => Object.entries(Object.groupBy(records, (record) => record[key] ?? "none")).map(([name, list]) => `${name} ${list.length}`).join(", ");
console.log(`${records.length} guidelines: ${count("tier")} | ${count("level")} | ${records.filter((record) => record.asks === undefined).length} without asks, ${records.filter((record) => record.figures.length > 0).length} with a picture`);
