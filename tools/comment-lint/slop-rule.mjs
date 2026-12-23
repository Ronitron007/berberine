import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { ownPaths, stagedPaths } from './git.mjs'
import { isChecked } from './scope.mjs'

const NEEDED_PACKAGES = ['typescript', 'css-tree']
const INSTALL = 'Run "corepack pnpm install --frozen-lockfile" in this worktree, and then commit again.'

const isInstalled = (name) => {
  try {
    createRequire(import.meta.url).resolve(name)
    return true
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return false
    throw error
  }
}

export function missingForComments(root) {
  const missing = NEEDED_PACKAGES.filter((name) => !isInstalled(name))
  if (missing.length === 0 || !stagedPaths(root).some(isChecked)) return { missing }
  return { missing, stop: `R9 comments: cannot read the staged code, because these packages are missing: ${missing.join(', ')}. ${INSTALL}` }
}

export async function commentFailures(root) {
  const { findComments } = await import('./rules.mjs')
  return ownPaths(root).filter((path) => isChecked(path) && existsSync(join(root, path))).flatMap((path) => {
    const lines = findComments(path, readFileSync(join(root, path), 'utf8')).map((comment) => comment.line)
    if (lines.length === 0) return []
    return [`R9 comments: ${path} (lines: ${lines.slice(0, 6).join(', ')}) has ${lines.length} > limit 0. Say it in the code. "node tools/comment-lint/cli.mjs --all --fix" removes the comments.`]
  })
}
