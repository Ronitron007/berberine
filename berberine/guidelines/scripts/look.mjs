import { mkdir, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { LOOK_RULES, look, loudness } from "../src/looks/rules.ts";

const AT_ONCE = 8;
const MOTIONS = { light: { reducedMotion: "no-preference", settle: 300 }, dark: { reducedMotion: "reduce", settle: 120 } };
const SETTLE_AGAIN = 400;
const BROKEN = ["storyErrored", "storyMissing", "storyThrewException", "playFunctionThrewException"];
const MOVING_RULES = ["text-contrast", "almost-aligned"];
const { values } = parseArgs({ options: { url: { type: "string", default: "http://localhost:6016" }, only: { type: "string", default: "" }, look: { type: "string", default: "today,next" }, mode: { type: "string", default: "light,dark" }, out: { type: "string" }, sums: { type: "string" }, list: { type: "boolean", default: false } } });
const looks = values.look.split(",");
const LAYERS = ["colours", "surface", "shape", "type"];
const { entries } = await (await fetch(`${values.url}/index.json`)).json();
const stories = Object.values(entries).filter((entry) => entry.type === "story" && entry.id.includes(values.only)).map((entry) => entry.id);
if (stories.length === 0) throw new Error(`no story has "${values.only}" in its id`);

async function behindTexts(page, helper, texts) {
  const shot = (await page.screenshot({ scale: "css" })).toString("base64");
  return helper.evaluate(async ([data, boxes]) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const { width: imageWidth, height: imageHeight } = image;
    const paint = new OffscreenCanvas(imageWidth, imageHeight).getContext("2d", { willReadFrequently: true });
    paint.drawImage(image, 0, 0);
    image.close();
    return boxes.map(({ left, top, right, bottom }) => {
      const [x, y] = [Math.max(0, Math.floor(left)), Math.max(0, Math.floor(top))];
      const [width, height] = [Math.min(imageWidth, Math.ceil(right)) - x, Math.min(imageHeight, Math.ceil(bottom)) - y];
      if (width < 2 || height < 2) return "";
      const { data: pixels } = paint.getImageData(x, y, width, height);
      const counts = new Map();
      for (let at = 0; at < pixels.length; at += 4) {
        const color = `${pixels[at]},${pixels[at + 1]},${pixels[at + 2]}`;
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
      return [...counts].reduce((most, one) => one[1] > most[1] ? one : most)[0];
    });
  }, [shot, texts.map((text) => text.box)]);
}

const measure = stripTypeScriptTypes(await readFile(new URL("../src/looks/measure.ts", import.meta.url), "utf8")).replaceAll(/^export /gmu, "");
const browser = await chromium.launch({ channel: "chrome" });
const found = [];
const modes = values.mode.split(",");

async function open(colorScheme, story) {
  const context = await browser.newContext({ colorScheme, viewport: { width: 320, height: 300 }, reducedMotion: MOTIONS[colorScheme].reducedMotion });
  const page = await context.newPage();
  await page.addInitScript(`globalThis.measureLook = (() => { ${measure}\nreturn measure })()`);
  await page.addInitScript(() => {
    let channel;
    Object.defineProperty(globalThis, "__STORYBOOK_ADDONS_CHANNEL__", {
      configurable: true,
      get: () => channel,
      set: (next) => {
        channel = next;
        for (const event of ["storyRendered", "storyErrored", "storyMissing", "storyThrewException", "playFunctionThrewException"]) next.on(event, (about) => { globalThis.ended = { event, story: typeof about === "string" ? about : undefined }; });
      },
    });
  });
  await page.goto(`${values.url}/iframe.html?id=${story}&viewMode=story`);
  await page.addStyleTag({ content: "[data-openui-devtools-root] { display: none !important; }" });
  return page;
}

async function lookAt(page, helper, job) {
  for (const wanted of looks) {
    await page.evaluate(([name, layers]) => {
      const isKit = name === "today" || name === "next";
      const skin = isKit ? "berberine" : name;
      if (!isKit && ![...document.styleSheets].some((sheet) => sheet.ownerNode.textContent.includes(`="${skin}"]`))) throw new Error(`Storybook has no skin ${skin}`);
      document.body.dataset.kit = isKit ? name : "today";
      for (const layer of layers) document.documentElement.setAttribute(`data-skin-${layer}`, skin);
    }, [wanted, LAYERS]);
    const wholePage = await page.evaluate(() => document.querySelector("[data-brne=page]") !== null);
    const once = async (settle) => {
      await page.waitForTimeout(settle);
      const facts = await page.evaluate(() => globalThis.measureLook("#storybook-root"));
      return { faults: look({ ...facts, behind: await behindTexts(page, helper, facts.texts) }, wholePage), loud: loudness(facts) };
    };
    const first = await once(MOTIONS[job.mode].settle);
    const isMoving = first.faults.some(({ rule }) => MOVING_RULES.includes(rule));
    found.push({ ...job, look: wanted, ...(isMoving ? await once(SETTLE_AGAIN) : first) });
  }
}

async function work(mode, mine) {
  const helper = await (await browser.newContext()).newPage();
  const page = await open(mode, mine[0]);
  for (const story of mine) {
    try {
      if (story !== mine[0]) {
        await page.evaluate((storyId) => {
          globalThis.ended = undefined;
          history.replaceState(null, "", `?id=${storyId}&viewMode=story`);
          globalThis.__STORYBOOK_ADDONS_CHANNEL__.emit("setCurrentStory", { storyId, viewMode: "story" });
        }, story);
      }
      await page.waitForFunction((id) => globalThis.ended !== undefined && [id, undefined].includes(globalThis.ended.story), story, { timeout: 30_000 });
      const ended = await page.evaluate(() => globalThis.ended.event);
      if (BROKEN.includes(ended)) throw new Error(ended);
      await page.evaluate(() => document.fonts.ready);
      await lookAt(page, helper, { mode, story });
    } catch (error) {
      found.push({ mode, story, look: "none", faults: [{ rule: "did-not-draw", what: error.message.split("\n")[0] }], loud: { outlines: 0, shadows: 0, sizes: 0, corners: 0 } });
    }
  }
}
const lanes = modes.flatMap((mode) => Array.from({ length: Math.min(Math.ceil(AT_ONCE / modes.length), stories.length) }, (_, lane, all = Math.min(Math.ceil(AT_ONCE / modes.length), stories.length)) => [mode, stories.filter((_story, at) => at % all === lane)]));
try {
  await Promise.all(lanes.map(([mode, mine]) => work(mode, mine)));
} finally {
  await browser.close();
}

if (values.out !== undefined) {
  await mkdir(dirname(values.out), { recursive: true });
  await writeFile(values.out, JSON.stringify(found, null, 1));
}
const of = (name) => found.filter((one) => one.look === name);
const mean = (list, key) => (list.reduce((sum, one) => sum + one.loud[key], 0) / Math.max(1, list.length)).toFixed(1);
const count = (name, rule) => of(name).flatMap((one) => one.faults).filter((fault) => fault.rule === rule).length;
const rows = [...LOOK_RULES, { id: "did-not-draw", name: "Did not draw" }].map(({ id, name }) => ({ id, name, ...Object.fromEntries(looks.map((one) => [one, count(id === "did-not-draw" ? "none" : one, id)])) }));
const loud = ["outlines", "shadows", "sizes", "corners"].map((name) => ({ name, ...Object.fromEntries(looks.map((one) => [one, mean(of(one), name)])) }));
if (values.sums !== undefined) await writeFile(values.sums, `${JSON.stringify({ drawings: stories.length * modes.length, rows, loud }, null, 1)}\n`);
console.log(`${stories.length} stories in ${values.mode}`);
for (const row of [{ name: "rule", ...Object.fromEntries(looks.map((one) => [one, one])) }, ...rows, ...loud.map((row) => ({ ...row, name: `mean ${row.name}` }))]) console.log(row.name.padEnd(28), looks.map((one) => String(row[one]).padStart(7)).join(""));
if (values.list) for (const one of found) for (const fault of one.faults) console.log(`${one.look} ${one.mode} ${one.story} | ${fault.rule}: ${fault.what}`);
