import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { to: { type: "string", default: join(homedir(), "berberine-widgets", "guidelines") } } });
const HERE = fileURLToPath(new URL("..", import.meta.url));
const BERBERINE = join(HERE, "..");
const TEMPLATE = join(BERBERINE, "mcp", "widget", "template", "page");
const LIB = ["cache", "meaning", "pictures", "record", "search"];
const DATA = ["adopted.jsonl", "guidelines.jsonl", "vectors.bin"];

const to = (...parts) => join(values.to, ...parts);
await rm(to("src"), { recursive: true, force: true });
await rm(to("page"), { recursive: true, force: true });
for (const folder of ["src/lib", "page/next", "data"]) await mkdir(to(folder), { recursive: true });
await cp(join(HERE, "widget", "src"), to("src"), { recursive: true });
for (const file of ["index.html", "main.tsx"]) await cp(join(TEMPLATE, file), to("page", file));
await cp(join(HERE, "widget", "page"), to("page"), { recursive: true });
for (const file of ["scenes.tsx", "shared.ts"]) await cp(join(BERBERINE, "storybook", "stories", file), to("page", file));
for (const file of ["tokens.css", "parts.css"]) await cp(join(BERBERINE, "shell", "src", "next", file), to("page", "next", file));
await writeFile(to("page", "styles.css"), `${(await readFile(join(TEMPLATE, "styles.css"), "utf8")).replace('@source "./";', '@import "./next/tokens.css";\n@import "./next/parts.css";\n@import "./own.css";\n@source "./";')}`);
await cp(join(BERBERINE, "mcp", "src", "word-rank.ts"), to("src", "lib", "word-rank.ts"));
for (const name of LIB) await writeFile(to("src", "lib", `${name}.ts`), (await readFile(join(HERE, "src", `${name}.ts`), "utf8")).replace("@berberine/mcp/word-rank", "./word-rank.ts"));
for (const file of DATA) await cp(join(HERE, "data", file), to("data", file));
const SHOWN_COUNTS = { "text-size": "Text under 11 points", "target-size": "Too small to hit", "window-margin": "Too close to the window edge", "corner-in-corner": "Corners that do not fit", "control-gap": "Controls too close together", "one-space-scale": "Odd spaces" };
const { drawings, rows, loud } = JSON.parse(await readFile(join(HERE, "data", "looks.json"), "utf8"));
const outlines = loud.find(({ name }) => name === "outlines");
const counts = { drawings, rows: [...rows.filter(({ id }) => id in SHOWN_COUNTS).map(({ id, today, next }) => ({ name: SHOWN_COUNTS[id], today: String(today), next: String(next) })), { name: "Outlines in one drawing, on average", today: outlines.today, next: outlines.next }] };
await writeFile(to("page", "counts.ts"), `export const COUNTS: { drawings: number, rows: { name: string, today: string, next: string }[] } = ${JSON.stringify(counts, null, 2)}\n`);
await writeFile(to("src", "place.ts"), `export const DATA = ${JSON.stringify(to("data"))}\n`);
for (const file of (await readdir(to("src"), { recursive: true })).filter((name) => name.endsWith(".ts"))) {
  await writeFile(to("src", file), (await readFile(to("src", file), "utf8")).replaceAll(/(from '\.[^']*)\.ts'/g, "$1.js'"));
}
console.log(`The widget is in ${values.to}. Install it with widget_install.`);
