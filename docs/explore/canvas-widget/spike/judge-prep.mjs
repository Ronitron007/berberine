import { execFileSync } from 'node:child_process';
import { readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const electron = process.env.ELECTRON || resolve(here, '../../../../apps/desktop/node_modules/.bin/electron');
const out = process.argv[2];
if (!out) {
  console.error('usage: node judge-prep.mjs <output-folder>');
  process.exit(2);
}
if (existsSync(join(out, 'mapping.json'))) {
  console.error(`${out} already has a mapping.json. Give a new folder.`);
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const entries = [];
for (const run of readdirSync(join(here, 'runs')).sort()) {
  const dir = join(here, 'runs', run);
  const versions = readdirSync(dir).filter((f) => /^v\d\.(json|js)$/.test(f)).sort();
  if (!versions.length) { entries.push({ run, missing: true }); continue; }
  const picks = [...new Set([versions[0], versions[versions.length - 1]])];
  for (const file of picks) entries.push({ run, file, version: file.slice(0, 2), last: file === versions[versions.length - 1], versions: versions.length });
}

const renderable = entries.filter((e) => !e.missing);
const order = renderable.map((_, i) => i).sort(() => Math.random() - 0.5);
order.forEach((index, position) => {
  const entry = renderable[index];
  entry.code = `img-${String(position + 1).padStart(2, '0')}`;
  const prefix = join(out, entry.code);
  try {
    const stdout = execFileSync(electron, [join(here, 'render.cjs'), join(here, 'runs', entry.run, entry.file), prefix, '--no-labels'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const json = JSON.parse(stdout.split('\n').find((l) => l.startsWith('{')));
    entry.checks = json.checks?.map((c) => c.check) ?? [];
    entry.parts = json.parts;
    entry.rendered = existsSync(`${prefix}.png`);
  } catch (error) {
    entry.rendered = false;
    entry.error = String(error.stdout || error.message).slice(0, 300);
  }
});

writeFileSync(join(out, 'mapping.json'), JSON.stringify(entries, null, 1));
for (const e of entries) console.log(e.missing ? `${e.run}: no version file` : `${e.code}  ${e.run}  ${e.file}  parts=${e.parts}  rendered=${e.rendered}  checks=${(e.checks || []).length}`);
