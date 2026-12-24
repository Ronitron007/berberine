import { ownFiles } from '../comment-lint/git.mjs'
import { isVendored } from '../comment-lint/scope.mjs'
import { groupsOf, newPairs, pathOf, symbolOf } from './groups.mjs'
import { findClones, MIN_LINES, ScanError } from './scan.mjs'
import { piecesOf, unitsOf } from './units.mjs'

export { ScanError }

const IN_SCOPE = [
  /^berberine\/.*\.(?:tsx?|m?js)$/u,
  /^apps\/desktop\/src\/(?:berberine-[^/]*|preload-widget-bar)\.ts$/u,
  /^tools\/.*\.m?js$/u,
]
const TEST_FILE = /\/tests\/|\.(?:spec|test|stories)\.[a-z]+$/u
const KNOWN_LINES = 4
const NEXT = 'Keep one and call it from both places, or move it to a shared helper.'
const acceptText = ([first, second]) => `If they only look alike, add ["${first}", "${second}"] to "duplicates" in tools/slop-baseline.json.`

export const isCompared = (path) => IN_SCOPE.some((pattern) => pattern.test(path)) && !TEST_FILE.test(path) && !isVendored(path)

function symbolReader(files) {
  const sources = new Map(files.map(({ path, source }) => [path, source]))
  const read = new Map()
  const unitsIn = (path) => {
    if (!read.has(path)) read.set(path, unitsOf(path, sources.get(path) ?? ''))
    return read.get(path)
  }
  return {
    piecesIn: (side) => piecesOf(unitsIn(side.path), side).map((piece) => ({ ...piece, path: side.path, key: `${side.path}#${piece.symbol}` })),
    exists: (key) => unitsIn(pathOf(key)).units.some(({ symbol }) => symbol === symbolOf(key)),
  }
}

const mostLines = (pieces) => pieces.reduce((most, piece) => (piece.ownLines > most.ownLines ? piece : most))

const wholeFunction = (pieces) => pieces.findLast(({ start, end }) => start === pieces[0].start && end === pieces[0].end)

function functionPairs({ kind, sides }, piecesIn) {
  const [first, second] = sides.map(piecesIn)
  if (kind === 'similar') return [[wholeFunction(first), wholeFunction(second)]]
  if (first.length !== second.length) return [[mostLines(first), mostLines(second)]]
  return first.map((piece, position) => [piece, second[position]])
}

const isShiftedList = ({ sides: [first, second] }) =>
  first.path === second.path && Math.min(first.end, second.end) > Math.max(first.start, second.start)

const likeness = ({ kind, similarity }) => {
  if (kind === 'exact') return 'is the same code as'
  if (kind === 'renamed') return 'is the same code with other names as'
  return `is ${String(Math.round(similarity * 100))}% the same as`
}

const place = ({ path, symbol, start, end }) => `${path}:${String(start)}-${String(end)} (${symbol})`

const linesOf = ([first, second]) => Math.min(first.ownLines, second.ownLines)

const pairsWithLines = (pairs, lines) => {
  const long = pairs.filter((pair) => linesOf(pair) >= lines)
  return long.length > 0 ? long : pairs.toSorted((a, b) => linesOf(b) - linesOf(a)).slice(0, 1)
}

const keysOf = (pair) => pair.map(({ key }) => key)

export const measureDuplicates = (root, jscpd) => duplicatesIn(ownFiles(root, isCompared), jscpd)

export function duplicatesIn(files, jscpd) {
  const { piecesIn, exists } = symbolReader(files)
  const clones = findClones(jscpd, files).filter((clone) => !isShiftedList(clone)).map((clone) => ({ ...clone, pairs: functionPairs(clone, piecesIn) }))
  const groups = groupsOf(clones.flatMap(({ pairs }) => pairsWithLines(pairs, KNOWN_LINES)).map(keysOf))
  return { groups, compare: (knownGroups) => compareDuplicates({ clones, exists, groups }, knownGroups) }
}

function compareDuplicates({ clones, exists, groups }, knownGroups) {
  const found = clones.flatMap((clone) => pairsWithLines(clone.pairs, MIN_LINES).map((pair) => ({ clone, pair, keys: keysOf(pair) })))
  const added = new Set(newPairs(found.map(({ keys }) => keys), knownGroups, exists))
  const failures = found.filter(({ keys }) => added.has(keys)).map(({ clone, keys, pair: [first, second] }) =>
    `R3 duplicate-code: ${place(first)} ${likeness(clone)} ${place(second)}, ${String(first.end - first.start + 1)} lines. ${NEXT} ${acceptText(keys)}`)
  const current = new Set(groups.flat())
  const cleared = knownGroups.flat().filter((key) => !current.has(key))
  return { failures, improvements: cleared.map((key) => `R3 duplicate-code: ${key} cleared`) }
}
