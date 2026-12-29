const K1 = 1.2
const B = 0.75
const STOP_WORDS: readonly string[] = [
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'each', 'for', 'from', 'i', 'in', 'into', 'is', 'it', 'its', 'me', 'my',
  'need', 'needs', 'of', 'on', 'one', 'or', 'some', 'such', 'that', 'the', 'their', 'this', 'to', 'we', 'with', 'you', 'your',
]

function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1)
  return word
}

export function terms(text: string): string[] {
  return text.replaceAll(/([a-z0-9])([A-Z])/gu, '$1 $2').toLowerCase().split(/[^a-z0-9]+/u)
    .filter((word) => word !== '' && !STOP_WORDS.includes(word)).map(stem)
}

interface Doc<T> { item: T; counts: Map<string, number>; length: number }
export interface WordIndex<T> { docs: Array<Doc<T>>; df: Map<string, number>; averageLength: number }
export interface WordScore<T> { item: T; score: number; found: number }

export function wordIndex<T>(items: readonly T[], fieldsOf: (item: T) => ReadonlyArray<readonly [text: string, weight: number]>): WordIndex<T> {
  const docs = items.map((item) => {
    const counts = new Map<string, number>()
    let length = 0
    for (const [text, weight] of fieldsOf(item)) {
      for (const term of terms(text)) {
        counts.set(term, (counts.get(term) ?? 0) + weight)
        length += weight
      }
    }
    return { item, counts, length }
  })
  const df = new Map<string, number>()
  for (const doc of docs) for (const term of doc.counts.keys()) df.set(term, (df.get(term) ?? 0) + 1)
  return { docs, df, averageLength: docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(docs.length, 1) }
}

export function wordScores<T>(query: readonly string[], index: WordIndex<T>): Array<WordScore<T>> {
  const total = index.docs.length
  return index.docs.map((doc) => {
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
    return { item: doc.item, score, found }
  })
}
