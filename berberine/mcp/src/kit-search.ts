import type { PartMeta, PartsCatalog } from './kit-types.ts'
import { terms, wordIndex, wordScores, type WordIndex } from './word-rank.ts'

export interface ComponentBrief { summary: string; needs: string[] }

export interface PrimaryPartMatch { part: string; purpose: string; importPath: string; score: number }

export interface BriefMatchResponse {
  results: Array<{
    need: string
    best?: PrimaryPartMatch
    alternatives: Array<{ part: string; purpose: string; importPath: string }>
    note?: string
  }>
  sharedProps: Record<string, string>
}

export interface ProgramNeedResult {
  need: string
  matches: Array<{ part: string; purpose: string; entry: string; signature: string; score: number }>
  note?: string
}

export const NO_PART = 'no part fits, make your own'
const MIN_SCORE = 1
const MIN_COVERAGE = 1 / 3

const indexOf = (catalog: PartsCatalog): WordIndex<PartMeta> => wordIndex(Object.values(catalog.meta), (meta) => [
  [[meta.name, ...meta.exports].join(' '), 3], [meta.matchWords.join(', '), 2], [meta.purpose, 1],
])

interface Ranked { meta: PartMeta; score: number }

function rank(need: string, index: WordIndex<PartMeta>, keep: (meta: PartMeta) => boolean = () => true): Ranked[] {
  const query = [...new Set(terms(need))]
  return wordScores(query, index)
    .filter(({ item, score, found }) => keep(item) && query.length > 0 && score >= MIN_SCORE && found >= query.length * MIN_COVERAGE)
    .map(({ item, score }) => ({ meta: item, score: Math.round(score * 100) / 100 }))
    .sort((a, b) => b.score - a.score || a.meta.name.localeCompare(b.meta.name))
}

const importPathOf = (name: string) => `@berberine/shell/ui/${name}.tsx`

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

export function matchProgramNeeds(needs: readonly string[], catalog: PartsCatalog, topK = 3): ProgramNeedResult[] {
  const index = indexOf(catalog)
  return needs.map((need) => {
    const matches = rank(need, index, (meta) => meta.program.length > 0).slice(0, topK).flatMap(({ meta, score }) =>
      meta.program.map(({ entry, signature }) => ({ part: meta.name, purpose: meta.purpose, entry, signature, score })))
    return matches.length === 0 ? { need, matches, note: NO_PART } : { need, matches }
  })
}
