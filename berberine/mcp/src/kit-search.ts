/**
 * The search of "Ask first" (spec `kit_matching`, S6, S7): for each need of a component brief, the parts of the widget kit
 * that fit, or "no part fits, make your own". It ranks with BM25 over the match data of `dist/parts.json`: the name and
 * the exports of a part count 3 times, its `@match-words` 2 times, and its purpose 1 time. No word of a part lives here.
 *
 * A part fits a need when its score is at least `MIN_SCORE` and it has at least a third of the words of the need. Thus
 * one shared word, such as "graph" in "3d webgl shader graph", does not make a match.
 * @module @berberine/mcp/kit-search
 */
import type { PartMeta, PartsCatalog } from './kit-types.ts'

/** What an agent sends before it writes a page: what the widget is, and one line for each component it needs. */
export interface ComponentBrief { summary: string; needs: string[] }

/** The best part for a need. Its types are in `sharedProps`, one time for the whole answer. */
export interface PrimaryPartMatch { part: string; purpose: string; importPath: string; score: number }

export interface BriefMatchResponse {
  results: Array<{
    need: string
    best?: PrimaryPartMatch
    /** Other parts that fit, with no types: the argument `parts` of `widget_guide` gives their props. */
    alternatives: Array<{ part: string; purpose: string; importPath: string }>
    /** `NO_PART` when no part fits. */
    note?: string
  }>
  /** The types of each best part, by its import path. */
  sharedProps: Record<string, string>
}

/** The parts with an OpenUI entry that fit one need of a program. */
export interface ProgramNeedResult {
  need: string
  matches: Array<{ part: string; purpose: string; entry: string; signature: string; score: number }>
  note?: string
}

export const NO_PART = 'no part fits, make your own'
const K1 = 1.2
const B = 0.75
const MIN_SCORE = 1
const MIN_COVERAGE = 1 / 3
const STOP_WORDS: readonly string[] = [
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'each', 'for', 'from', 'i', 'in', 'into', 'is', 'it', 'its', 'me', 'my',
  'need', 'needs', 'of', 'on', 'one', 'or', 'some', 'such', 'that', 'the', 'their', 'this', 'to', 'we', 'with', 'you', 'your',
]

/** A word without a simple plural ending, so "tabs" finds "tab". */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

/** The search words of a text: lowercase, split at camel case and at each other sign, with no stop word. */
function terms(text: string): string[] {
  return text.replaceAll(/([a-z0-9])([A-Z])/gu, '$1 $2').toLowerCase().split(/[^a-z0-9]+/u)
    .filter((word) => word !== '' && !STOP_WORDS.includes(word)).map(stem)
}

interface Doc { meta: PartMeta; counts: Map<string, number>; length: number }
interface Index { docs: Doc[]; df: Map<string, number>; averageLength: number }

function docOf(meta: PartMeta): Doc {
  const counts = new Map<string, number>()
  let length = 0
  const add = (text: string, weight: number) => {
    for (const term of terms(text)) {
      counts.set(term, (counts.get(term) ?? 0) + weight)
      length += weight
    }
  }
  add([meta.name, ...meta.exports].join(' '), 3)
  add(meta.matchWords.join(', '), 2)
  add(meta.purpose, 1)
  return { meta, counts, length }
}

function indexOf(catalog: PartsCatalog): Index {
  const docs = Object.values(catalog.meta).map(docOf)
  const df = new Map<string, number>()
  for (const doc of docs) for (const term of doc.counts.keys()) df.set(term, (df.get(term) ?? 0) + 1)
  const averageLength = docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(docs.length, 1)
  return { docs, df, averageLength }
}

interface Ranked { meta: PartMeta; score: number }

/** The parts that fit one need, the best first. `keep` limits the parts, and IDF still counts each part. */
function rank(need: string, index: Index, keep: (meta: PartMeta) => boolean = () => true): Ranked[] {
  const query = [...new Set(terms(need))]
  const total = index.docs.length
  const ranked: Ranked[] = []
  for (const doc of index.docs) {
    if (!keep(doc.meta)) continue
    let score = 0
    let found = 0
    for (const term of query) {
      const count = doc.counts.get(term) ?? 0
      if (count === 0) continue
      const df = index.df.get(term) ?? 0
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5))
      score += idf * count * (K1 + 1) / (count + K1 * (1 - B + B * doc.length / index.averageLength))
      found += 1
    }
    if (query.length > 0 && score >= MIN_SCORE && found >= query.length * MIN_COVERAGE) ranked.push({ meta: doc.meta, score: Math.round(score * 100) / 100 })
  }
  return ranked.sort((a, b) => b.score - a.score || a.meta.name.localeCompare(b.meta.name))
}

const importPathOf = (name: string) => `@berberine/shell/ui/${name}.tsx`

/** For each need of the brief: the best part with its types, up to `maxAlternatives` other parts, or `NO_PART`. */
export function matchBrief(brief: ComponentBrief, catalog: PartsCatalog, maxAlternatives = 2): BriefMatchResponse {
  const index = indexOf(catalog)
  const sharedProps: Record<string, string> = {}
  const results = brief.needs.map((need) => {
    const [top, ...rest] = rank(need, index)
    const alternatives = rest.slice(0, maxAlternatives).map(({ meta }) => ({ part: meta.name, purpose: meta.purpose, importPath: importPathOf(meta.name) }))
    if (top === undefined) return { need, alternatives, note: NO_PART }
    const best = { part: top.meta.name, purpose: top.meta.purpose, importPath: importPathOf(top.meta.name), score: top.score }
    const types = catalog.parts[top.meta.name]
    if (types !== undefined) sharedProps[best.importPath] = types
    return { need, best, alternatives }
  })
  return { results, sharedProps }
}

/** For each need of a program: the entries of the best `topK` parts that a program can use, or `NO_PART`. */
export function matchProgramNeeds(needs: readonly string[], catalog: PartsCatalog, topK = 3): ProgramNeedResult[] {
  const index = indexOf(catalog)
  return needs.map((need) => {
    const matches = rank(need, index, (meta) => meta.program.length > 0).slice(0, topK).flatMap(({ meta, score }) =>
      meta.program.map(({ entry, signature }) => ({ part: meta.name, purpose: meta.purpose, entry, signature, score })))
    return matches.length === 0 ? { need, matches, note: NO_PART } : { need, matches }
  })
}
