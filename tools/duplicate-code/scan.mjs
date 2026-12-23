import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const SETTINGS = {
  minTokens: 60,
  minLines: 6,
  similarity: 0.65,
  crossFormats: ['js-ts'],
  ignorePattern: ["(?m)^import\\s[^'\"]*['\"][^'\"]*['\"]"],
  gitignore: false,
  reporters: ['json'],
  noTips: true,
}

const FLAGS = ['--ignore-identifiers=consistent', '--config', '../jscpd.json', '--output', '../out', '--silent', '.']
const INSTALL = 'Run "corepack pnpm install --frozen-lockfile" in this worktree, and then try again.'

export class ScanError extends Error {}

function runJscpd(jscpd, tree) {
  if (jscpd === undefined) throw new ScanError(`R3 duplicate-code: jscpd is not installed. ${INSTALL}`)
  try {
    execFileSync(jscpd, FLAGS, { cwd: tree, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    throw new ScanError(`R3 duplicate-code: jscpd stopped, because it is too old or cannot read the code. ${INSTALL}\n${error.stderr}`, { cause: error })
  }
}

export function findClones(jscpd, files) {
  if (files.length === 0) return []
  const work = mkdtempSync(join(tmpdir(), 'berberine-slop-jscpd-'))
  const tree = join(work, 'tree')
  try {
    for (const { path, source } of files) {
      mkdirSync(dirname(join(tree, path)), { recursive: true })
      writeFileSync(join(tree, path), source)
    }
    writeFileSync(join(work, 'jscpd.json'), JSON.stringify(SETTINGS))
    runJscpd(jscpd, tree)
    const { duplicates } = JSON.parse(readFileSync(join(work, 'out', 'jscpd-report.json'), 'utf8'))
    return duplicates.map(({ kind, lines, similarity, firstFile, secondFile }) => ({
      kind,
      lines,
      similarity,
      sides: [firstFile, secondFile].map(({ name, start, end }) => ({ path: name, start, end })),
    }))
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
