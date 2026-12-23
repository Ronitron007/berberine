#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const OLD = ['deep', 'widgets'].join('')

const LIVING_DOCS_FAIL = false

const RECORDS = readFileSync(join(ROOT, 'tools/name-check-records.txt'), 'utf8').split('\n').map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'))

const KEEP = [
  ['docs/specs/rename.md', 'the spec of the rename names the old name'],
  ['remote/ref/', 'a frozen copy of the repository at a date'],
  ['remote/briefs/', 'records'],
  ['remote/ARCHITECTURE.md', 'a record; it cites lines of remote/ref/'],
  ['remote/MAPPING.md', 'a record; it cites lines of remote/ref/'],
  ['remote/CRITIQUE-code-sonnet.md', 'a record'],
  ['remote/CRITIQUE-r2.md', 'a record'],
  ['remote/REVIEW-hardening-sonnet.md', 'a record'],
  ['remote/E2E-RESULTS.md', 'a record'],
  ['apps/desktop/tests/berberine-migration.spec.ts', 'builds old homes for the migration test'],
  ['tools/rename-migration.mjs', 'makes an old home with the old commit for the migration check'],
  ['tools/name-check.mjs', 'this check'],
  ['tools/name-check-records.txt', 'the list of records names record folders of the old name'],
]

const DW_KEEP = ['remote/']

const ALLOWED_SPANS = [
  new RegExp(`Ronitron007/${OLD}(?![\\w-])`, 'gi'),
  new RegExp(`rohanmalik/${OLD}(?![\\w-])`, 'gi'),
  new RegExp(`~/${OLD}(?![\\w-])`, 'gi'),
  new RegExp(`\\bref/(?:${OLD}/|apps/desktop/src/${OLD}-)`, 'g'),
]

const MARKER = 'name-check: old-name'
const NAME = new RegExp(`deep[-_ ]?widgets`, 'i')
const DW = /data-dw(?![A-Za-z0-9_])|dataset\.dw(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])dwm?-[a-z]/

const kept = (path, list) => list.some((item) => (item.endsWith('/') ? path.startsWith(item) : path === item))
const record = (path) => !path.endsWith('README.md') && kept(path, RECORDS)
const keptPath = (path) => record(path) || kept(path, KEEP.map(([item]) => item))
const livingDoc = (path) => path.startsWith('docs/')

function search() {
  const pattern = `deep[-_ ]?widgets|data-dw|dataset\\.dw|(?<![A-Za-z0-9_])dwm?-[a-z]`
  try {
    return execFileSync('git', ['grep', '--untracked', '-n', '-I', '-i', '-P', '-e', pattern, '--', '.'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  } catch (error) {
    if (error.status === 1) return ''
    throw error
  }
}

function paths() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    .split('\0').filter(Boolean)
}

const findings = []
const warnings = new Map()
const hit = (path, text, finding) => {
  const rest = ALLOWED_SPANS.reduce((value, span) => value.replace(span, ''), text)
  if (!NAME.test(rest) && (kept(path, DW_KEEP) || !DW.test(rest))) return
  if (livingDoc(path) && !LIVING_DOCS_FAIL) warnings.set(path, (warnings.get(path) ?? 0) + 1)
  else findings.push(finding)
}
for (const path of new Set(paths())) {
  if (!keptPath(path)) hit(path, path, `${path}: the path has the old name`)
}
for (const line of search().split('\n')) {
  const match = /^(.*?):(\d+):(.*)$/s.exec(line)
  if (match === null) continue
  const [, path, number, text] = match
  if (!keptPath(path) && !text.includes(MARKER)) hit(path, text, `${path}:${number}: ${text.trim().slice(0, 200)}`)
}

for (const finding of findings) console.log(finding)
if (warnings.size > 0) {
  console.log(`name-check: warning: ${String(warnings.size)} living docs have the old name. The docs PR of the rename renames them and sets LIVING_DOCS_FAIL:`)
  for (const [path, count] of [...warnings].sort()) console.log(`  warning ${path}: ${String(count)} hit${count === 1 ? '' : 's'}`)
}
console.log(`name-check: ${String(findings.length)} finding${findings.length === 1 ? '' : 's'} of the old name outside the kept places`)
process.exit(findings.length === 0 ? 0 : 1)
