import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const splitPaths = (output) => output.split('\0').filter((path) => path !== '')

export const repoRoot = (cwd) => git(cwd, ['rev-parse', '--show-toplevel']).trim()

export const stagedPaths = (root) => splitPaths(git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']))

export const trackedPaths = (root) => splitPaths(git(root, ['ls-files', '-z']))

export const stagedContent = (root, path) => git(root, ['cat-file', 'blob', `:${path}`])

const OWN_FOLDERS = ['berberine', 'tools', 'apps/desktop']

export const ownPaths = (root) =>
  splitPaths(git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...OWN_FOLDERS]))

const readBlobs = (root, ids) => {
  const output = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: ids.join('\n'), maxBuffer: 256 * 1024 * 1024 })
  let offset = 0
  return ids.map(() => {
    const headerEnd = output.indexOf('\n', offset)
    const size = Number(output.toString('utf8', offset, headerEnd).split(' ')[2])
    offset = headerEnd + size + 2
    return output.toString('utf8', headerEnd + 1, headerEnd + 1 + size)
  })
}

export const ownIndexFiles = (root, isWanted) => {
  const entries = splitPaths(git(root, ['ls-files', '-z', '--stage', '--', ...OWN_FOLDERS])).flatMap((entry) => {
    const [mode, id] = entry.split(' ')
    const path = entry.slice(entry.indexOf('\t') + 1)
    return mode.startsWith('100') && isWanted(path) ? [{ path, id }] : []
  })
  const sources = readBlobs(root, entries.map(({ id }) => id))
  return entries.map(({ path }, position) => ({ path, source: sources[position] }))
}

export const worktreeSource = (root, path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '')

export const isCommitting = (root) => stagedPaths(root).length > 0

export const ownFiles = (root, isWanted) =>
  isCommitting(root) ? ownIndexFiles(root, isWanted) : ownPaths(root).filter(isWanted).map((path) => ({ path, source: worktreeSource(root, path) }))
