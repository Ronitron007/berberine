import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { ownIndexFiles, ownPaths, stagedPaths } from './git.mjs'
import { isChecked } from './scope.mjs'

const NEEDED_PACKAGES = ['typescript', 'css-tree']
const INSTALL = 'Run "corepack pnpm install --frozen-lockfile" in this worktree, and then commit again.'
const FIX = '"node tools/comment-lint/cli.mjs --all --fix" removes the comments.'
const FIX_AND_STAGE = `${FIX} Then stage the file again.`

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

const worktreeSource = (root, path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '')

const worktreeFiles = (root) => ownPaths(root).filter(isChecked).map((path) => ({ path, source: worktreeSource(root, path) }))

export async function commentFailures(root) {
  const { findComments } = await import('./rules.mjs')
  const isCommit = stagedPaths(root).length > 0
  const files = isCommit ? ownIndexFiles(root, isChecked) : worktreeFiles(root)
  return files.flatMap(({ path, source }) => {
    const lines = findComments(path, source).map((comment) => comment.line)
    if (lines.length === 0) return []
    const onlyStaged = isCommit && findComments(path, worktreeSource(root, path)).length === 0
    const next = onlyStaged ? `Only the staged file has them. Stage it again: git add ${path}` : `Say it in the code. ${isCommit ? FIX_AND_STAGE : FIX}`
    return [`R9 comments: ${path} (lines: ${lines.slice(0, 6).join(', ')}) has ${lines.length} > limit 0. ${next}`]
  })
}
