import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot, stagedContent, stagedPaths, trackedPaths } from './git.mjs'
import { findComments } from './rules.mjs'
import { isChecked } from './scope.mjs'
import { shapeChange } from './shape.mjs'
import { stripComments } from './strip.mjs'

const usage = 'Usage: node tools/comment-lint/cli.mjs [--all] [--json] [--fix]'
const knownFlags = new Set(['--all', '--json', '--fix'])

const isRegularFile = (path) => {
  try {
    return lstatSync(path).isFile()
  } catch {
    return false
  }
}

const firstLine = (text) => {
  const [first = ''] = text.split('\n')
  return first === text ? text : `${first} …`
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

const fixFiles = (root, files, all) => {
  let removed = 0
  let changed = 0
  const refused = []
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    const comments = findComments(file, source)
    if (comments.length === 0) continue
    const stripped = stripComments(source, comments)
    const change = shapeChange(file, source, stripped)
    if (change !== undefined) {
      refused.push(`  ${file}: ${change}`)
      continue
    }
    writeFileSync(join(root, file), stripped)
    removed += comments.length
    changed += 1
  }
  const restage = all || changed === 0 ? '' : ' Stage the files again before you commit.'
  process.stdout.write(`comment-lint: removed ${plural(removed, 'comment')} from ${plural(changed, 'file')}.${restage}\n`)
  if (refused.length === 0) return 0
  const reason = `comment-lint: ${plural(refused.length, 'file')} not changed, because the removal changes the code. Remove these comments by hand.`
  process.stderr.write(`${[reason, ...refused].join('\n')}\n`)
  return 1
}

const report = (findings, all) => {
  if (findings.length === 0) return 0
  const lines = [
    `comment-lint: ${plural(findings.length, 'comment')} found. This repo does not allow code comments in its own code.`,
    ...findings.map((finding) => `  ${finding.file}:${finding.line}  ${firstLine(finding.text)}`),
    `Remove the comments, or run "node tools/comment-lint/cli.mjs ${all ? '--all ' : ''}--fix" and stage the files again.`,
  ]
  process.stderr.write(`${lines.join('\n')}\n`)
  return 1
}

const main = (args) => {
  if (args.some((flag) => !knownFlags.has(flag))) {
    process.stderr.write(`${usage}\n`)
    return 2
  }
  const all = args.includes('--all')
  const root = repoRoot(process.cwd())
  const candidates = (all ? trackedPaths(root) : stagedPaths(root)).filter(isChecked)
  const files = all || args.includes('--fix') ? candidates.filter((file) => isRegularFile(join(root, file))) : candidates
  if (args.includes('--fix')) return fixFiles(root, files, all)

  const findings = files.flatMap((file) => {
    const source = all ? readFileSync(join(root, file), 'utf8') : stagedContent(root, file)
    return findComments(file, source).map((comment) => ({ file, line: comment.line, text: comment.text }))
  })
  if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(findings, null, 2)}\n`)
    return findings.length === 0 ? 0 : 1
  }
  return report(findings, all)
}

process.exitCode = main(process.argv.slice(2))
