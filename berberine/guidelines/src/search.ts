import { terms, wordIndex, wordScores } from '@berberine/mcp/word-rank'
import { closeness, normalised, type Meaning } from './meaning.ts'
import type { Guideline, Level, Tier } from './record.ts'

export interface Filters { tier?: Tier; category?: string; part?: string; level?: Level; check?: string; pictures?: boolean; forUs?: boolean }
export interface Found { guideline: Guideline; score: number }
export interface GuidelineSearch { count: number; byMeaning: boolean; find: (query: string, filters?: Filters, limit?: number) => Found[]; get: (id: string) => Guideline | undefined }
export interface Vectors { size: number; of: (id: string) => Int8Array | undefined }

const VECTOR_SCALE = 127
const WORD_SHARE = 0.2
const LEAST_CLOSENESS = 0.2
const LIMIT = 10

const spoken = (names: readonly string[]): string => names.filter((name) => name !== '*').join(', ').replaceAll('-', ' ')

export const meaningText = ({ rule, why, topic, category, parts }: Guideline): string => `${rule} ${why} ${topic}. ${spoken([category])}. ${spoken(parts)}`

export function vectorOf(guideline: Guideline, meaning: Meaning): Int8Array {
  const sum = meaning.of(meaningText(guideline)).map((value) => value * 2)
  for (const ask of guideline.asks ?? []) for (const [at, value] of meaning.of(ask).entries()) sum[at] = (sum[at] as number) + value
  return Int8Array.from(normalised(sum), (value) => Math.round(value * VECTOR_SCALE))
}

export function writeVectors(vectors: ReadonlyMap<string, Int8Array>, size: number): Uint8Array {
  const header = new TextEncoder().encode(JSON.stringify({ size, ids: [...vectors.keys()] }))
  const file = new Uint8Array(4 + header.length + vectors.size * size)
  new DataView(file.buffer).setUint32(0, header.length, true)
  file.set(header, 4)
  for (const [at, vector] of [...vectors.values()].entries()) file.set(vector, 4 + header.length + at * size)
  return file
}

export function readVectors(file: Uint8Array): Vectors {
  const headerLength = new DataView(file.buffer, file.byteOffset).getUint32(0, true)
  const { size, ids } = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + headerLength))) as { size: number; ids: string[] }
  const values = new Int8Array(file.buffer, file.byteOffset + 4 + headerLength, ids.length * size)
  const places = new Map(ids.map((id, at) => [id, values.subarray(at * size, (at + 1) * size)]))
  return { size, of: (id) => places.get(id) }
}

function passes(guideline: Guideline, { tier, category, part, level, check, pictures, forUs }: Filters): boolean {
  return (tier === undefined || guideline.tier === tier)
    && (category === undefined || guideline.category === category || guideline.also.includes(category))
    && (part === undefined || guideline.parts.includes(part))
    && (level === undefined || guideline.level === level)
    && (check === undefined || guideline.check === check)
    && (pictures !== true || guideline.figures.length > 0)
    && (forUs !== true || guideline.level !== 'not-for-us')
}

export function guidelineSearch(guidelines: readonly Guideline[], brain?: { meaning: Meaning; vectors: Vectors }): GuidelineSearch {
  const index = wordIndex(guidelines, (guideline) => [
    [`${guideline.rule} ${guideline.topic} ${spoken(guideline.parts)}`, 2], [spoken([guideline.category, ...guideline.also]), 1], [`${guideline.why} ${(guideline.asks ?? []).join(' ')}`, 1],
  ])
  const byId = new Map(guidelines.flatMap((guideline) => [guideline.id, ...guideline.aliases].map((id) => [id, guideline] as const)))
  const find: GuidelineSearch['find'] = (query, filters = {}, limit = LIMIT) => {
    const kept = guidelines.map((guideline) => passes(guideline, filters))
    if (query.trim() === '') return guidelines.filter((_, at) => kept[at]).slice(0, limit).map((guideline) => ({ guideline, score: 0 }))
    const words = wordScores([...new Set(terms(query))], index)
    const best = Math.max(...words.map(({ score }) => score)) || 1
    const asked = brain?.meaning.of(query)
    const scored = words.map(({ item, score }) => {
      const vector = asked === undefined ? undefined : brain?.vectors.of(item.id)
      if (asked === undefined || vector === undefined) return { guideline: item, score: score / best }
      return { guideline: item, score: (1 - WORD_SHARE) * closeness(asked, vector) / VECTOR_SCALE + WORD_SHARE * score / best }
    })
    const least = asked === undefined ? 0 : LEAST_CLOSENESS
    return scored.filter(({ score }, at) => kept[at] === true && score > least).sort((one, other) => other.score - one.score).slice(0, limit)
  }
  return { count: guidelines.length, byMeaning: brain !== undefined, find, get: (id) => byId.get(id) }
}
