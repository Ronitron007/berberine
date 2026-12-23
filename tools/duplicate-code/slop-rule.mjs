import { ownFiles } from '../comment-lint/git.mjs'
import { groupsOf, newPairs, pathOf, symbolOf } from './groups.mjs'
import { findClones, ScanError } from './scan.mjs'
import { symbolAt, unitsOf } from './units.mjs'

export { ScanError }

const IN_SCOPE = [
  /^berberine\/.*\.(?:tsx?|m?js)$/u,
  /^apps\/desktop\/src\/(?:berberine-[^/]*|preload-widget-bar)\.ts$/u,
  /^tools\/.*\.m?js$/u,
]
const TEST_FILE = /\/tests\/|\.(?:spec|test|stories)\.[a-z]+$/u
const NEXT = 'Keep one and call it from both places, or move it to a shared helper.'

export const isCompared = (path) => IN_SCOPE.some((pattern) => pattern.test(path)) && !TEST_FILE.test(path)

const allSymbols = (units) => units.flatMap((unit) => [unit.symbol, ...allSymbols(unit.inner)])

function symbolReader(files) {
  const sources = new Map(files.map(({ path, source }) => [path, source]))
  const read = new Map()
  const unitsIn = (path) => {
    if (!read.has(path)) read.set(path, sources.has(path) ? unitsOf(path, sources.get(path)) : [])
    return read.get(path)
  }
  return {
    keyOf: ({ path, start, end }) => `${path}#${symbolAt(unitsIn(path), start, end)}`,
    exists: (key) => allSymbols(unitsIn(pathOf(key))).includes(symbolOf(key)),
  }
}

const isShiftedList = ({ sides: [first, second] }) =>
  first.path === second.path && Math.min(first.end, second.end) > Math.max(first.start, second.start)

const likeness = ({ kind, similarity }) => {
  if (kind === 'exact') return 'is the same code as'
  if (kind === 'renamed') return 'is the same code with other names as'
  return `is ${String(Math.round(similarity * 100))}% the same as`
}

const place = ({ path, start, end }, key) => `${path}:${String(start)}-${String(end)} (${symbolOf(key)})`

export const measureDuplicates = (root, jscpd) => duplicatesIn(ownFiles(root, isCompared), jscpd)

export function duplicatesIn(files, jscpd) {
  const { keyOf, exists } = symbolReader(files)
  const clones = findClones(jscpd, files).filter((clone) => !isShiftedList(clone)).map((clone) => ({ ...clone, keys: clone.sides.map(keyOf) }))
  const groups = groupsOf(clones.map(({ keys }) => keys))
  return { groups, compare: (knownGroups) => compareDuplicates({ clones, exists, groups }, knownGroups) }
}

function compareDuplicates({ clones, exists, groups }, knownGroups) {
  const added = new Set(newPairs(clones.map(({ keys }) => keys), knownGroups, exists))
  const failures = clones.filter(({ keys }) => added.has(keys)).map((clone) => {
    const [first, second] = clone.sides.map((side, position) => place(side, clone.keys[position]))
    return `R3 duplicate-code: ${first} ${likeness(clone)} ${second}, ${String(clone.lines)} lines. ${NEXT}`
  })
  const current = new Set(groups.flat())
  const cleared = knownGroups.flat().filter((key) => !current.has(key))
  return { failures, improvements: cleared.map((key) => `R3 duplicate-code: ${key} cleared`) }
}
