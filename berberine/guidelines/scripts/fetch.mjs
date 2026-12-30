import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheFolder } from "../src/cache.ts";

const APPLE = "https://developer.apple.com";
const MATERIAL = "https://m3.material.io";
const PARALLEL = 4;

async function download(url) {
  for (let attempt = 1; ; attempt += 1) {
    const answer = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } }).catch((error) => error);
    if (answer instanceof Response && answer.ok) return answer.text();
    if (attempt === 3) throw new Error(`${url} gave ${answer instanceof Response ? answer.status : answer.message}`);
    await new Promise((done) => setTimeout(done, 2000 * attempt));
  }
}

async function downloadAll(jobs) {
  const queue = [...jobs];
  const failed = [];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
        if (existsSync(job.file)) continue;
        try {
          await writeFile(job.file, await download(job.url));
        } catch (error) {
          failed.push(error.message);
        }
      }
    }),
  );
  return failed;
}

function applePages(index) {
  const pages = new Map();
  const walk = (node, trail) => {
    if (node.type === "article") pages.set(node.path, { path: node.path, title: node.title, trail });
    for (const child of node.children ?? []) walk(child, [...trail, node.title]);
  };
  for (const nodes of Object.values(index.interfaceLanguages)) for (const node of nodes) walk(node, []);
  return [...pages.values()];
}

function materialRoutes(source) {
  const start = source.indexOf('{"v":[{"slug":""');
  const raw = source.slice(start, source.indexOf("')", start)).replaceAll("\\'", "'").replaceAll("\\\\", "\\");
  return JSON.parse(raw).v.filter((route) => route.exportedCarbonFileId);
}

async function fetchApple(root) {
  const folder = join(root, "hig");
  await mkdir(join(folder, "pages"), { recursive: true });
  const index = JSON.parse(await download(`${APPLE}/tutorials/data/index/design--human-interface-guidelines`));
  const pages = applePages(index);
  await writeFile(join(folder, "pages.json"), JSON.stringify(pages, null, 1));
  const failed = await downloadAll(
    pages.map((page) => ({
      url: `${APPLE}/tutorials/data${page.path}.json`,
      file: join(folder, "pages", `${page.path.split("/").at(-1)}.json`),
    })),
  );
  return { pages: pages.length, failed };
}

async function fetchMaterial(root) {
  const folder = join(root, "m3");
  await mkdir(join(folder, "pages"), { recursive: true });
  const home = await download(`${MATERIAL}/components/buttons/guidelines`);
  const script = home.match(/main\.[a-z0-9]+\.js/)[0];
  const source = await download(`${MATERIAL}/static/angular/${script}`);
  const version = source.match(/carbonVersion:"([^"]+)"/)[1];
  const routes = materialRoutes(source);
  await writeFile(join(folder, "routes.json"), JSON.stringify({ version, routes }, null, 1));
  const failed = await downloadAll(
    routes.map((route) => ({
      url: `${MATERIAL}/_dsm/content/m3/${version}/${route.exportedCarbonFileId}`,
      file: join(folder, "pages", `${route.slug.replaceAll("/", "__") || "home"}.json`),
    })),
  );
  return { version, pages: routes.length, failed };
}

const root = cacheFolder();
await mkdir(root, { recursive: true });
const [apple, material] = await Promise.all([fetchApple(root), fetchMaterial(root)]);
console.log(JSON.stringify({ root, apple, material }, null, 1));
if (apple.failed.length + material.failed.length > 0) process.exitCode = 1;
