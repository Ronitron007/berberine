import { parseArgs } from "node:util";
import { openGuidelines } from "../src/library.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { tier: { type: "string" }, category: { type: "string" }, part: { type: "string" }, level: { type: "string" }, check: { type: "string" }, pictures: { type: "boolean" }, limit: { type: "string", default: "8" }, json: { type: "boolean", default: false } },
});
const { limit, json, ...filters } = values;
const library = await openGuidelines();
const found = library.find(positionals.join(" "), filters, Number(limit));
if (!library.byMeaning) console.error("The model file is missing, so this search uses words only. README.md tells how to make it.");
if (json) console.log(JSON.stringify(found, null, 2));
else {
  for (const { guideline, score } of found) {
    console.log(`${score.toFixed(2)}  ${guideline.rule}`);
    console.log(`      ${guideline.id} | in ${guideline.tier === "both" ? "both guides" : `${guideline.tier} only`} | ${guideline.category} | ${guideline.level ?? "no level"} | ${guideline.figures.length} pictures`);
    for (const { guide, url } of guideline.sources.slice(0, 2)) console.log(`      ${guide}: ${url}`);
  }
}
