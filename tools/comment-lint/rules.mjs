import { cssComments } from './css-comments.mjs'
import { tsComments } from './ts-comments.mjs'

const SCRIPT_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/u
const STYLE_FILE = /\.css$/u

const IN_SCOPE = [
  /^berberine\//u,
  /^tools\//u,
  /^apps\/desktop\/(?:[^/]+\/)*berberine-[^/]+$/u,
  /^apps\/desktop\/src\/preload-widget-bar\.ts$/u,
]

const EXCLUDED = [
  /^berberine\/shell\/src\/berberine-tokens\.css$/u,
  /^berberine\/mcp\/widget\/widget\.d\.ts$/u,
  /^berberine\/mcp\/widget\/template\//u,
  /^berberine\/mcp\/widget\/seed\/[^/]+\/page\/(?:index\.html|main\.tsx|styles\.css)$/u,
]

const KEEPS_DOC_COMMENTS = /^berberine\/shell\/src\/ui\//u

const ALLOWED = [
  /^\/\/\/\s*<(?:reference|amd-module)\s/u,
  /^(?:\/\/|\/\*)\s*@ts-(?:check|nocheck|ignore|expect-error)\b/u,
  /^(?:\/\/|\/\*)\s*(?:oxlint|eslint)-(?:disable|enable)\b/u,
  /^(?:\/\/|\/\*\*?)\s*@vitest-environment\s/u,
  /^\/\*\s*@vite-ignore\s*\*\/$/u,
  /^\/\*\s*[#@]__(?:PURE|NO_SIDE_EFFECTS)__\s*\*\/$/u,
  /^\/\/[#@]\s*sourceMappingURL=/u,
  /^\/\*!/u,
  /@(?:license|preserve)\b/u,
  /^\/\/\s*ignore-error:\s*\S/u,
  /^\/\/\s*name-check: old-name\b/u,
  /^\/\*\s*css-selector-gate:/u,
]

const TRIM_MARKER = /^\/\/\s*berberine-trim:/u

export const isChecked = (path) =>
  (SCRIPT_FILE.test(path) || STYLE_FILE.test(path)) &&
  IN_SCOPE.some((pattern) => pattern.test(path)) &&
  !EXCLUDED.some((pattern) => pattern.test(path))

const isAllowed = (path, comment) =>
  comment.inEmptyCatch === true ||
  (KEEPS_DOC_COMMENTS.test(path) && comment.text.startsWith('/**')) ||
  ALLOWED.some((pattern) => pattern.test(comment.text))

function trimBlocks(comments) {
  const kept = new Set()
  let last
  for (const comment of comments) {
    const goesOn = last !== undefined && comment.ownLine && comment.line === last.line + 1 && comment.text.startsWith('//')
    last = TRIM_MARKER.test(comment.text) || goesOn ? comment : undefined
    if (last !== undefined) kept.add(comment)
  }
  return kept
}

export function findComments(path, source) {
  const comments = STYLE_FILE.test(path) ? cssComments(source) : tsComments(source, path)
  const trimmed = trimBlocks(comments)
  return comments.filter((comment) => !trimmed.has(comment) && !isAllowed(path, comment))
}
