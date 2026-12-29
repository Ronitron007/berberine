import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheFolder } from "../src/cache.ts";

const APPLE = "https://developer.apple.com";
const MATERIAL = "https://m3.material.io";
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", "#x27": "'" };
const VERDICTS = { DO: "do", DONT: "dont", CAUTION: "caution" };

const squeeze = (text) => text.replace(/\s+/g, " ").trim();
const slugOf = (text) => squeeze(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function plain(html) {
  return squeeze(
    html
      .replace(/<br\s*\/?>/g, " ")
      .replace(/<\/(td|th)>/g, " | ")
      .replace(/<\/(p|li|tr|div)>/g, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&([a-z]+|#x?[0-9a-f]+);/gi, (whole, name) => ENTITIES[name] ?? whole),
  );
}

class Passages {
  constructor(guide, page) {
    this.guide = guide;
    this.page = page;
    this.list = [];
    this.heads = [];
  }

  heading(level, text, anchor) {
    this.heads = [...this.heads.filter((head) => head.level < level), { level, text, anchor }];
  }

  add(kind, text, figures = []) {
    if (text === "" && figures.length === 0) return undefined;
    const anchor = this.heads.findLast((head) => head.anchor !== undefined)?.anchor;
    const passage = {
      ref: `${this.guide}:${this.page.slug}#${this.list.length + 1}`,
      guide: this.guide,
      page: this.page.title,
      group: this.page.group,
      heads: this.heads.map((head) => head.text),
      url: anchor === undefined ? this.page.url : `${this.page.url}#${anchor}`,
      kind,
      text,
      figures,
    };
    this.list.push(passage);
    return passage;
  }

  illustrate(figure) {
    const last = this.list.at(-1);
    const head = this.heads.map((item) => item.text).join("/");
    if (last !== undefined && last.heads.join("/") === head) last.figures.push(figure);
    else this.add("figure", figure.alt, [figure]);
  }
}

function appleText(inline, references) {
  return (inline ?? [])
    .map((item) => {
      if (item.type === "text") return item.text;
      if (item.type === "codeVoice") return item.code;
      if (item.type === "reference") return item.overridingTitle ?? references[item.identifier]?.title ?? "";
      return appleText(item.inlineContent, references);
    })
    .join("");
}

const MARKS = { "crossout@2x.png": "dont", "checkmark@2x.png": "do" };

function markedFigures(figures) {
  const kept = [];
  for (const figure of figures) {
    const mark = MARKS[figure.url.split("/").at(-1)];
    if (mark === undefined) kept.push({ ...figure });
    else if (kept.length > 0) kept.at(-1).verdict = mark;
  }
  return kept;
}

function appleFigure(identifier, references) {
  const media = references[identifier];
  if (media === undefined || !["image", "video"].includes(media.type)) return undefined;
  const pick = (scheme) => media.variants?.find((variant) => variant.traits?.includes(scheme))?.url;
  const link = (path) => (path === undefined ? undefined : `${APPLE}/tutorials${path}`);
  const alt = squeeze(media.alt ?? "");
  const verdict = /incorrect|\bX\b.*(circle|usage)/.test(alt) ? "dont" : /checkmark.*(circle|usage)|\bcorrect usage/.test(alt) ? "do" : undefined;
  return { type: media.type, url: link(pick("light") ?? media.variants?.[0]?.url), dark: link(pick("dark")), poster: media.poster === undefined ? undefined : appleFigure(media.poster, references)?.url, alt, verdict };
}

function appleBlocks(blocks, references, out) {
  for (const block of blocks ?? []) {
    if (block.type === "heading") {
      out.heading(block.level, block.text, block.anchor);
    } else if (block.type === "paragraph") {
      const inline = block.inlineContent.filter((item) => item.type !== "text" || item.text.trim() !== "");
      const media = inline.filter((item) => item.type === "image" || item.type === "video");
      const text = squeeze(appleText(inline, references));
      if (text !== "") out.add(inline[0]?.type === "strong" ? "rule" : "prose", text);
      for (const item of media) {
        const figure = appleFigure(item.identifier, references);
        if (figure !== undefined) out.illustrate(figure);
      }
    } else if (block.type === "video" || block.type === "image") {
      const figure = appleFigure(block.identifier, references);
      if (figure !== undefined) out.illustrate(figure);
    } else if (block.type === "table") {
      const cell = (content) => content.map((item) => squeeze(appleText(item.inlineContent, references)) || appleFigure(item.inlineContent?.[0]?.identifier, references)?.alt || "").join(" ");
      out.add("table", block.rows.map((row) => row.map(cell).join(" | ")).join("\n"));
    } else if (block.type === "unorderedList" || block.type === "orderedList") {
      const lines = block.items.map((item) => item.content.map((part) => squeeze(appleText(part.inlineContent, references))).join(" "));
      out.add("list", lines.map((line) => `- ${line}`).join("\n"));
    } else if (block.type === "row") {
      for (const column of block.columns) appleBlocks(column.content, references, out);
    } else if (block.type === "tabNavigator") {
      for (const tab of block.tabs) appleBlocks(tab.content, references, out);
    } else if (block.type === "aside") {
      appleBlocks(block.content, references, out);
    }
  }
}

async function extractApple(root) {
  const pages = JSON.parse(await readFile(join(root, "hig", "pages.json"), "utf8"));
  const all = [];
  for (const page of pages) {
    const slug = page.path.split("/").at(-1);
    const data = JSON.parse(await readFile(join(root, "hig", "pages", `${slug}.json`), "utf8"));
    const out = new Passages("hig", { slug, title: page.title, group: page.trail.slice(1).join(" / "), url: `${APPLE}${page.path}` });
    for (const section of data.primaryContentSections ?? []) appleBlocks(section.content, data.references, out);
    all.push(...out.list);
  }
  return all;
}

function materialFigure(chunk) {
  const type = chunk.videoUrl ? "video" : "image";
  const url = chunk.videoUrl ?? chunk.imageUrlFife ?? chunk.imageUrl;
  if (!url) return undefined;
  return { type, url, alt: squeeze(chunk.altText ?? ""), verdict: VERDICTS[chunk.captionModifier] };
}

function materialText(html, out, figures) {
  const parts = html.match(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>|<table[\s\S]*?<\/table>|<[ou]l[^>]*>[\s\S]*?<\/[ou]l>|<p[^>]*>[\s\S]*?<\/p>/g) ?? [html];
  for (const part of parts) {
    const text = plain(part);
    if (text === "") continue;
    const heading = part.match(/^<h([1-6])/);
    if (heading !== null) out.heading(Number(heading[1]) + 1, text);
    else if (part.startsWith("<table")) out.add("table", part.split(/<\/tr>/).map(plain).filter(Boolean).join("\n"));
    else if (/^<[ou]l/.test(part)) out.add("list", part.split(/<\/li>/).map(plain).filter(Boolean).map((line) => `- ${line}`).join("\n"));
    else out.add("prose", text, figures.splice(0));
  }
}

async function extractMaterial(root) {
  const { routes } = JSON.parse(await readFile(join(root, "m3", "routes.json"), "utf8"));
  const all = [];
  for (const file of (await readdir(join(root, "m3", "pages"))).sort()) {
    const slug = file.replace(".json", "");
    const route = routes.find((item) => (item.slug.replaceAll("/", "__") || "home") === slug);
    const data = JSON.parse(await readFile(join(root, "m3", "pages", file), "utf8"));
    const page = { slug, title: data.title, group: slug.split("__").slice(0, -1).join(" / "), url: `${MATERIAL}/${route?.slug ?? slug.replaceAll("__", "/")}` };
    const out = new Passages("m3", page);
    for (const section of data.sections ?? []) {
      if (section.isVisible === false) continue;
      out.heads = [];
      if (data.sections.length > 1 && section.name) {
        out.heading(1, section.name);
        out.page = { ...page, url: `${page.url}/${slugOf(section.name)}` };
      }
      for (const block of section.contentBlocks ?? []) {
        if (block.isHidden) continue;
        const captioned = (chunk) => plain(chunk.footer ?? "") !== "";
        const loose = block.contentChunks.filter((chunk) => !captioned(chunk)).map(materialFigure).filter(Boolean);
        for (const chunk of block.contentChunks) {
          if (chunk.htmlValue) materialText(chunk.htmlValue, out, loose);
          const figure = materialFigure(chunk);
          if (figure !== undefined && captioned(chunk)) out.add(figure.verdict ?? "caption", plain(chunk.footer), [figure]);
        }
        for (const figure of loose) out.illustrate(figure);
      }
    }
    all.push(...out.list);
  }
  return all;
}

function asMarkdown(passages) {
  const lines = [`# ${passages[0].page} (${passages[0].guide})`];
  let heads = "";
  for (const passage of passages) {
    const next = passage.heads.join(" > ");
    if (next !== heads) lines.push("", `## ${next}`);
    heads = next;
    lines.push(`[${passage.ref.split("#")[1]}] ${passage.kind === "prose" ? "" : `(${passage.kind}) `}${passage.text}`);
    for (const figure of passage.figures) lines.push(`    figure${figure.verdict === undefined ? "" : ` ${figure.verdict}`}: ${figure.alt}`);
  }
  return `${lines.join("\n")}\n`;
}

const root = cacheFolder();
const passages = [...(await extractApple(root)), ...(await extractMaterial(root))].map((passage) => ({ ...passage, figures: markedFigures(passage.figures) }));
await writeFile(join(root, "passages.json"), JSON.stringify(passages, null, 1));
const pages = Map.groupBy(passages, (passage) => passage.ref.split("#")[0]);
for (const [key, list] of pages) {
  const [guide, slug] = key.split(":");
  await mkdir(join(root, "read", guide), { recursive: true });
  await writeFile(join(root, "read", guide, `${slug}.md`), asMarkdown(list));
}
const count = (guide) => passages.filter((passage) => passage.guide === guide);
console.log(["hig", "m3"].map((guide) => `${guide}: ${count(guide).length} passages, ${count(guide).flatMap((passage) => passage.figures).length} figures`).join("\n"));
