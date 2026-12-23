import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from './git.mjs'
import { isChecked } from './rules.mjs'
import { cssShape, tsShape } from './shape.mjs'

const usage = 'Usage: node tools/comment-lint/verify.mjs <commit before the removal> [<commit after it>]'

const main = ([before, after, ...rest]) => {
  if (before === undefined || rest.length > 0) {
    process.stderr.write(`${usage}\n`)
    return 2
  }
  const root = repoRoot(process.cwd())
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  const range = after === undefined ? [before] : [before, after]
  const changes = git('diff', '--no-renames', '--raw', '--abbrev=40', '-z', ...range).split('\0').filter((part) => part !== '')
  const problems = []
  let compared = 0
  for (let index = 0; index < changes.length; index += 2) {
    const [oldMode, newMode, , , status] = changes[index].slice(1).split(' ')
    const file = changes[index + 1]
    if (status !== 'M' || oldMode !== newMode || !isChecked(file)) {
      problems.push(`${file}: the change (${status}) is not a comment removal in a file that the linter checks`)
      continue
    }
    const shape = file.endsWith('.css') ? cssShape : tsShape
    const old = shape(git('show', `${before}:${file}`), file)
    const now = shape(after === undefined ? readFileSync(join(root, file), 'utf8') : git('show', `${after}:${file}`), file)
    const at = old.findIndex((token, position) => token !== now[position])
    if (at !== -1 || old.length !== now.length) {
      const place = at === -1 ? old.length : at
      problems.push(`${file}: token ${place} was ${JSON.stringify(old[place])} and is ${JSON.stringify(now[place])}`)
    }
    compared += 1
  }
  if (compared === 0) problems.push('no file changed')
  for (const problem of problems) process.stderr.write(`${problem}\n`)
  process.stdout.write(`comment-lint verify: ${compared} files compared, ${problems.length} problems\n`)
  return problems.length === 0 ? 0 : 1
}

process.exitCode = main(process.argv.slice(2))
