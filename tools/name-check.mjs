#!/usr/bin/env node
/**
 * The name check of the rename to berberine (`rename.all.check`, `docs/specs/rename.md`). It fails when the old app name
 * is in a file of the repository outside the places that `rename.keep` and `rename.boundary` allow.
 *
 * It searches the text of each tracked file and each new file that git does not ignore, with `git grep`, and the path
 * of each such file, with `git ls-files`, for these forms:
 * - the old name in any case, with or without a `-`, `_`, or space in it;
 * - the old prefix `dw`: `data-dw`, `dataset.dw`, and a name that starts with `dw-` or `dwm-`.
 *
 * Allowed:
 * - a path of {@link KEEP}, each with its reason;
 * - the GitHub repository and the local folder, which keep the old name until the operator moves them
 *   (`rename.decisions`);
 * - a line with the marker `name-check: old-name`, for code that must name an old folder or an old entry, such as the
 *   migration of `rename.migration`.
 *
 * Usage: `node tools/name-check.mjs`. Exit code 0: no finding. Exit code 1: one line for each finding.
 */
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const OLD = ['deep', 'widgets'].join('')

/** The paths that keep the old name. A path that ends with `/` keeps its whole folder. */
const KEEP = [
  // rename.keep: a record tells what happened at a date. The living docs move in the docs PR of the rename.
  ['docs/', 'records keep the old name; the living docs move in their own docs PR'],
  ['remote/ref/', 'a frozen copy of the repository at a date'],
  ['remote/briefs/', 'records'],
  ['remote/ARCHITECTURE.md', 'a record; it cites lines of remote/ref/'],
  ['remote/MAPPING.md', 'a record; it cites lines of remote/ref/'],
  ['remote/CRITIQUE-code-sonnet.md', 'a record'],
  ['remote/CRITIQUE-r2.md', 'a record'],
  ['remote/REVIEW-hardening-sonnet.md', 'a record'],
  ['remote/E2E-RESULTS.md', 'a record'],
  // The migration code and its checks make and read homes of the old name.
  ['apps/desktop/tests/berberine-migration.spec.ts', 'builds old homes for the migration test'],
  ['tools/rename-migration.mjs', 'makes an old home with the old commit for the migration check'],
  ['tools/name-check.mjs', 'this check'],
]

/** The prefix `dw` of the relay prototype is the name of its deployed Worker `dw-relay`, not the app name. */
const DW_KEEP = ['remote/']

/**
 * The old name of the repository and of the local folder, which stay until the operator moves them, and a path into the
 * frozen copy `remote/ref/`.
 */
const ALLOWED_SPANS = [
  // The end boundary keeps a longer name, such as an old folder or file under the folder, a finding.
  new RegExp(`Ronitron007/${OLD}(?![\\w-])`, 'gi'),
  new RegExp(`rohanmalik/${OLD}(?![\\w-])`, 'gi'),
  new RegExp(`~/${OLD}(?![\\w-])`, 'gi'),
  new RegExp(`\\bref/(?:${OLD}/|apps/desktop/src/${OLD}-)`, 'g'),
]

const MARKER = 'name-check: old-name'
const NAME = new RegExp(`deep[-_ ]?widgets`, 'i')
const DW = /data-dw(?![A-Za-z0-9_])|dataset\.dw(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])dwm?-[a-z]/

const kept = (path, list) => list.some((item) => (item.endsWith('/') ? path.startsWith(item) : path === item))

function search() {
  const pattern = `deep[-_ ]?widgets|data-dw|dataset\\.dw|(?<![A-Za-z0-9_])dwm?-[a-z]`
  try {
    return execFileSync('git', ['grep', '--untracked', '-n', '-I', '-i', '-P', '-e', pattern, '--', '.'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  } catch (error) {
    if (error.status === 1) return ''
    throw error
  }
}

/** Each tracked path and each new path that git does not ignore. */
function paths() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
    .split('\0').filter(Boolean)
}

const findings = []
for (const path of new Set(paths())) {
  if (kept(path, KEEP.map(([item]) => item))) continue
  const rest = ALLOWED_SPANS.reduce((value, span) => value.replace(span, ''), path)
  if (NAME.test(rest) || (!kept(path, DW_KEEP) && DW.test(rest))) findings.push(`${path}: the path has the old name`)
}
for (const hit of search().split('\n')) {
  const match = /^(.*?):(\d+):(.*)$/s.exec(hit)
  if (match === null) continue
  const [, path, line, text] = match
  if (kept(path, KEEP.map(([item]) => item)) || text.includes(MARKER)) continue
  const rest = ALLOWED_SPANS.reduce((value, span) => value.replace(span, ''), text)
  if (NAME.test(rest) || (!kept(path, DW_KEEP) && DW.test(rest))) findings.push(`${path}:${line}: ${text.trim().slice(0, 200)}`)
}

for (const finding of findings) console.log(finding)
console.log(`name-check: ${String(findings.length)} finding${findings.length === 1 ? '' : 's'} of the old name outside the kept places`)
process.exit(findings.length === 0 ? 0 : 1)
