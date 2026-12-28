#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { traceAppPackages } from '../scripts/berberine-app-packages.mjs'

const LIST = fileURLToPath(new URL('../scripts/berberine-omitted-packages.txt', import.meta.url))
const RUNTIME = fileURLToPath(new URL('../apps/desktop/.desktop-build/targets/mac-arm64/dsh', import.meta.url))
const { values } = parseArgs({ options: { runtime: { type: 'string', default: RUNTIME }, write: { type: 'boolean', default: false } } })

const { platform, arch } = JSON.parse(readFileSync(join(values.runtime, 'desktop-runtime.json'), 'utf8'))
const { needed, missing, unused } = await traceAppPackages(values.runtime, { platform, arch })
const listed = readFileSync(LIST, 'utf8').split(/\r?\n/u).filter(Boolean)
const neededButListed = listed.filter((name) => needed.has(name))
const unlisted = unused.filter((name) => !listed.includes(name))

console.log(`${unused.length} installed packages that nothing imports, ${listed.length} packages in the list`)
for (const name of missing) console.log(`MISSING ${name} is not installed`)
for (const name of neededButListed) console.log(`NEEDED ${name} is in the list, but the app imports it`)
for (const name of unlisted) console.log(`UNLISTED ${name}: nothing imports it, and it is not in the list`)

if (missing.length > 0) process.exitCode = 1
else if (values.write) {
  const next = [...new Set([...listed, ...unused])].filter((name) => !needed.has(name)).sort()
  writeFileSync(LIST, `${next.join('\n')}\n`)
  console.log(`wrote ${next.length} packages to ${LIST}`)
} else if (neededButListed.length > 0) process.exitCode = 1
