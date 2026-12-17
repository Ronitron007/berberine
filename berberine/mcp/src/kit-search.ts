/**
 * Local BM25 lexical search over compiled kit metadata (`dist/parts.json`) for Ask-First
 * component briefs and OpenUI `@program` lookups. Contains zero hardcoded per-part synonyms.
 * @module @berberine/mcp/kit-search
 */
import type { PartMeta, PartsCatalog } from './kit-types.ts'

/** Agent-submitted component brief describing the widget and each UI piece needed. */
export interface ComponentBrief {
  summary: string
  needs: string[]
}

/** Top ranked React page kit match for a single need. */
export interface PrimaryPartMatch {
  part: string
  purpose: string
  importPath: string
  score: number
}

/** Runner-up React page kit match (name, purpose, and import path only — no `.d.ts` props). */
export interface AlternativePartMatch {
  part: string
  purpose: string
  importPath: string
}

/** Per-need result in a brief match response. */
export interface NeedMatchRow {
  need: string
  best?: PrimaryPartMatch
  alternatives: AlternativePartMatch[]
  note?: string
}

/** Full Ask-First response: per-need rankings plus deduplicated `.d.ts` props for unique #1 matches only. */
export interface BriefMatchResponse {
  results: NeedMatchRow[]
  sharedProps: Record<string, string>
}

/** One matched OpenUI `@program` entry for a program-only widget need. */
export interface ProgramPartMatch {
  part: string
  purpose: string
  entry: string
  signature: string
  score: number
}

/** Per-need result for OpenUI program-only widget matching. */
export interface ProgramNeedResult {
  need: string
  matches: ProgramPartMatch[]
  note?: string
}

const NO_FIT_NOTE = 'no part fits, make your own'
const BM25_K1 = 1.2
const BM25_B = 0.75
const MIN_SCORE = 1.4
const MIN_COVERAGE = 0.5
const STOP_WORDS: readonly string[] = [
  'a', 'an', 'and', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the', 'to', 'with',
]

/** Split camelCase/kebab-case text into normalized lowercase tokens with simple plural trimming. */
function tokenize(text: string): string[] {
  const split = text.replace(/([a-z0-9])([A-Z])/gu, '$1 $2').toLowerCase()
  const raw = split.match(/[a-z0-9]+/gu) ?? []
  const out: string[] = []
  for (const word of raw) {
    if (word.length <= 1 || STOP_WORDS.includes(word)) continue
    out.push(stem(word))
  }
  return out
}

function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && word.endsWith('es') && /(?:ch|sh|x|z|s)es$/u.test(word)) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

interface IndexedDoc {
  meta: PartMeta
  tf: Map<string, number>
  length: number
}

interface SearchIndex {
  docs: IndexedDoc[]
  df: Map<string, number>
  avgLen: number
}

function addWeightedTerms(tf: Map<string, number>, text: string, weight: number): number {
  let added = 0
  for (const tok of tokenize(text)) {
    tf.set(tok, (tf.get(tok) ?? 0) + weight)
    added += weight
  }
  return added
}

function buildIndex(items: readonly PartMeta[]): SearchIndex {
  const docs: IndexedDoc[] = []
  const df = new Map<string, number>()
  let totalLen = 0
  for (const meta of items) {
    const tf = new Map<string, number>()
    let length = 0
    length += addWeightedTerms(tf, meta.name, 3)
    length += addWeightedTerms(tf, meta.exports.join(' '), 3)
    length += addWeightedTerms(tf, meta.matchWords.join(' '), 2)
    length += addWeightedTerms(tf, meta.purpose, 1)
    for (const tok of tf.keys()) df.set(tok, (df.get(tok) ?? 0) + 1)
    docs.push({ meta, tf, length })
    totalLen += length
  }
  return { docs, df, avgLen: docs.length === 0 ? 1 : totalLen / docs.length }
}

function scoreDoc(doc: IndexedDoc, queryTokens: readonly string[], index: SearchIndex): number {
  const n = index.docs.length
  let score = 0
  let matched = 0
  for (const tok of queryTokens) {
    const freq = doc.tf.get(tok)
    if (freq === undefined) continue
    matched += 1
    const docFreq = index.df.get(tok) ?? 0
    const idf = Math.log(1 + (n - docFreq + 0.5) / (docFreq + 0.5))
    const denom = freq + BM25_K1 * (1 - BM25_B + BM25_B * (doc.length / index.avgLen))
    score += idf * ((freq * (BM25_K1 + 1)) / denom)
  }
  if (matched / queryTokens.length < MIN_COVERAGE) return 0
  return score
}

function rankQuery(query: string, index: SearchIndex, limit: number): Array<{ meta: PartMeta; score: number }> {
  const tokens = [...new Set(tokenize(query))]
  if (tokens.length === 0) return []
  const hits: Array<{ meta: PartMeta; score: number }> = []
  for (const doc of index.docs) {
    const score = scoreDoc(doc, tokens, index)
    if (score >= MIN_SCORE) hits.push({ meta: doc.meta, score })
  }
  hits.sort((a, b) => b.score - a.score || a.meta.name.localeCompare(b.meta.name))
  return hits.slice(0, limit)
}

/**
 * Match each need in a component brief against the widget kit catalog.
 * Returns per-need `#1` match + up to `maxAlternatives` runner-ups (name/purpose/import only),
 * and puts `.d.ts` props once per unique `#1` match in `sharedProps` to satisfy S7's context budget.
 * @param brief The widget summary and list of UI needs.
 * @param catalog Parsed `dist/parts.json` catalog.
 * @param maxAlternatives Maximum runner-up alternatives per need (default `2`).
 * @returns Ranked matches and deduplicated `.d.ts` props for primary matches.
 */
export function matchBrief(
  brief: ComponentBrief,
  catalog: PartsCatalog,
  maxAlternatives = 2,
): BriefMatchResponse {
  const index = buildIndex(Object.values(catalog.meta))
  const sharedProps: Record<string, string> = {}
  const results: NeedMatchRow[] = []

  for (const need of brief.needs) {
    const ranked = rankQuery(need, index, 1 + maxAlternatives)
    const top = ranked[0]
    if (top === undefined) {
      results.push({ need, alternatives: [], note: NO_FIT_NOTE })
      continue
    }
    const importPath = `@berberine/shell/ui/${top.meta.name}.tsx`
    const propsText = catalog.parts[top.meta.name]
    if (propsText !== undefined && !Object.hasOwn(sharedProps, importPath)) {
      sharedProps[importPath] = propsText
    }
    const alternatives: AlternativePartMatch[] = ranked.slice(1).map(({ meta }) => ({
      part: meta.name,
      purpose: meta.purpose,
      importPath: `@berberine/shell/ui/${meta.name}.tsx`,
    }))
    results.push({
      need,
      best: { part: top.meta.name, purpose: top.meta.purpose, importPath, score: Number(top.score.toFixed(3)) },
      alternatives,
    })
  }
  return { results, sharedProps }
}

/**
 * Match needs for an OpenUI program-only widget against parts that declare live `@program` entries.
 * Parts tagged `@program none:` or `@program later:` have empty `program` arrays and are excluded.
 * @param needs Plain-English UI needs requested by the agent.
 * @param catalog Parsed `dist/parts.json` catalog.
 * @param topK Maximum matches returned per need (default `3`).
 * @returns Matched OpenUI entries with positional signatures or `"no part fits, make your own"`.
 */
export function matchProgramNeeds(
  needs: readonly string[],
  catalog: PartsCatalog,
  topK = 3,
): ProgramNeedResult[] {
  const programParts = Object.values(catalog.meta).filter((meta) => meta.program.length > 0)
  const index = buildIndex(programParts)
  return needs.map((need) => {
    const ranked = rankQuery(need, index, topK)
    if (ranked.length === 0) return { need, matches: [], note: NO_FIT_NOTE }
    const matches: ProgramPartMatch[] = ranked.flatMap(({ meta, score }) =>
      meta.program.map((entry) => ({
        part: meta.name,
        purpose: meta.purpose,
        entry: entry.entry,
        signature: entry.signature,
        score: Number(score.toFixed(3)),
      })),
    )
    return { need, matches: matches.slice(0, topK) }
  })
}
