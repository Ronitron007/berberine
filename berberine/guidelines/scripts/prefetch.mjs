import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { openPictures } from "../src/pictures.ts";
import { parseGuidelines } from "../src/record.ts";

const { values } = parseArgs({ options: { level: { type: "string", default: "first" }, size: { type: "string", default: "small" }, each: { type: "string", default: "1" } } });
const guidelines = parseGuidelines(await readFile(new URL("../data/guidelines.jsonl", import.meta.url), "utf8")).filter((guideline) => values.level === "all" || guideline.level === values.level);
const figures = guidelines.flatMap(({ id, figures: own }) => own.slice(0, Number(values.each)).flatMap((figure) => figure.dark === undefined ? [figure] : [figure, { ...figure, url: figure.dark }]).map((figure) => ({ id, figure })));
const pictures = openPictures();
const results = await Promise.allSettled(figures.map(({ figure }) => pictures.file(figure, values.size)));
for (const [at, result] of results.entries()) if (result.status === "rejected") console.log(`${figures[at].id}: ${result.reason.message}`);
console.log(`${results.filter(({ status }) => status === "fulfilled").length} of ${figures.length} pictures`);
