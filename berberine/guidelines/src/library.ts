import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cacheFolder } from './cache.ts'
import { readMeaning } from './meaning.ts'
import { parseGuidelines } from './record.ts'
import { guidelineSearch, readVectors, type GuidelineSearch } from './search.ts'

const DATA = new URL('../data/', import.meta.url)

export async function openGuidelines(modelFile = join(cacheFolder(), 'minilm.bin')): Promise<GuidelineSearch> {
  const guidelines = parseGuidelines(await readFile(new URL('guidelines.jsonl', DATA), 'utf8'))
  if (!existsSync(modelFile)) return guidelineSearch(guidelines)
  const [model, vectors] = await Promise.all([readFile(modelFile), readFile(new URL('vectors.bin', DATA))])
  return guidelineSearch(guidelines, { meaning: readMeaning(model), vectors: readVectors(vectors) })
}
