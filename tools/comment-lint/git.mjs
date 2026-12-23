import { execFileSync } from 'node:child_process'

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const splitPaths = (output) => output.split('\0').filter((path) => path !== '')

export const repoRoot = (cwd) => git(cwd, ['rev-parse', '--show-toplevel']).trim()

export const stagedPaths = (root) => splitPaths(git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']))

export const trackedPaths = (root) => splitPaths(git(root, ['ls-files', '-z']))

export const stagedContent = (root, path) => git(root, ['cat-file', 'blob', `:${path}`])

export const ownPaths = (root) =>
  splitPaths(git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'berberine', 'tools', 'apps/desktop']))
