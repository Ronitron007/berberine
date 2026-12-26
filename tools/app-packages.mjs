#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { traceAppPackages } from '../scripts/berberine-app-packages.mjs'

const LIST = fileURLToPath(new URL('../scripts/berberine-omitted-packages.txt', import.meta.url))
const RUNTIME = fileURLToPath(new URL('../apps/desktop/.desktop-build/targets/mac-arm64/dsh', import.meta.url))
const { values } = parseArgs({ options: { runtime: { type: 'string', default: RUNTIME }, write: { type: 'boolean', default: false } } })

const { kept, missing, unused } = await traceAppPackages(values.runtime, { platform: 'darwin', arch: 'arm64' })
const listed = readFileSync(LIST, 'utf8').split('\n').filter(Boolean)
const needed = listed.filter((name) => kept.has(name))
const unlisted = unused.filter((name) => !listed.includes(name))

console.log(`${kept.size} packages kept, ${unused.length} installed packages that nothing imports, ${listed.length} in the list`)
for (const item of missing) console.log(`MISSING ${item}`)
for (const name of needed) console.log(`NEEDED ${name} is in the list, but the app imports it`)
for (const name of unlisted) console.log(`UNLISTED ${name}: nothing imports it, and it is not in the list`)

if (values.write) {
  const next = [...new Set([...listed, ...unused])].filter((name) => !kept.has(name)).sort()
  writeFileSync(LIST, `${next.join('\n')}\n`)
  console.log(`wrote ${next.length} packages to ${LIST}`)
} else if (missing.length > 0 || needed.length > 0) process.exitCode = 1
