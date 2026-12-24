#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const REPLAYS = join(ROOT, '.agents/skills/widget-state-models/widget_install/replay')
const ALL = ['newseed', 'sameseed', 'rollback', 'quarantine', 'safe', 'reserved', 'guard', 'replace', 'putback', 'legacy', 'committed', 'fallback']

const names = process.argv.slice(2)
const unknown = names.filter((name) => !ALL.includes(name))
if (unknown.length > 0) {
  console.error(`widgets-install-replay: unknown replay ${unknown.join(', ')}; use ${ALL.join(', ')}`)
  process.exit(2)
}
const failed = []
for (const name of names.length === 0 ? ALL : names) {
  console.log(`widgets-install-replay: ${name}`)
  const run = spawnSync(process.execPath, [join(REPLAYS, `replay-${name}.mjs`)], { stdio: 'inherit', env: { ...process.env, OPENUI_TELEMETRY_DISABLED: '1' } })
  if (run.status !== 0) failed.push(`${name} (exit ${String(run.status ?? run.signal)})`)
}
console.log(failed.length === 0 ? 'widgets-install-replay: pass' : `widgets-install-replay: fail: ${failed.join(', ')}`)
process.exit(failed.length === 0 ? 0 : 1)
