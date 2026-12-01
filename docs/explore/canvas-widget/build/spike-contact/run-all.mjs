import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [electron, runsDir] = process.argv.slice(2);
const out = join(here, 'out');
mkdirSync(out, { recursive: true });

for (const run of readdirSync(runsDir).sort()) {
  for (const file of readdirSync(join(runsDir, run)).filter((f) => /^v\d\.(json|js)$/.test(f)).sort()) {
    const prefix = join(out, `${run}-${file.slice(0, 2)}`);
    let line = '';
    try {
      const stdout = execFileSync(electron, [join(here, 'render.cjs'), join(runsDir, run, file), prefix, '--no-labels'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      line = stdout.split('\n').find((l) => l.startsWith('{')) || '';
      const summary = JSON.parse(line);
      if (summary.error) { console.log(`${run} ${file}: ERROR ${summary.error}`); continue; }
      const readback = JSON.parse(readFileSync(`${prefix}.readback.json`, 'utf8'));
      const c = readback.contacts;
      const old = readback.checks.filter((x) => x.check === 'overlap').length;
      const oldFloat = readback.checks.filter((x) => x.check === 'floating').map((x) => x.id);
      const floats = c.floating_groups.map((g) => `[${g.parts.join(',')}] nearest ${g.nearest ? `${g.nearest.from}->${g.nearest.to} gap ${g.nearest.gap}` : 'none'} above ${g.above_ground}`);
      console.log(`${run} ${file}: parts=${readback.parts.length} old_overlap_flags=${old} old_floating=${JSON.stringify(oldFloat)} touching_pairs=${c.touching_pairs} on_ground=${c.on_ground.length} floating_groups=${c.floating_groups.length} tests=${c.tests} ms=${c.ms} frameMismatch=${c.frameMismatch}`);
      for (const f of floats) console.log(`    floating: ${f.slice(0, 230)}`);
    } catch (error) {
      console.log(`${run} ${file}: FAILED ${String(error.stdout || error.message).slice(0, 200)} ${line.slice(0, 200)}`);
    }
  }
}
