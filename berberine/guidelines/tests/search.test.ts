import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import type { Meaning } from '../src/meaning.ts'
import { normalised } from '../src/meaning.ts'
import { parseGuidelines } from '../src/record.ts'
import { guidelineSearch, readVectors, vectorOf, writeVectors } from '../src/search.ts'

const data = async (name: string) => readFile(new URL(`../data/${name}`, import.meta.url))
const guidelines = parseGuidelines((await data('guidelines.jsonl')).toString())
const byWords = guidelineSearch(guidelines)
const get = (id: string) => {
  const guideline = byWords.get(id)
  if (guideline === undefined) throw new Error(id)
  return guideline
}

const TOPICS = [['corner', 'round', 'radius'], ['colour', 'accent', 'yellow']]
const twoTopics: Meaning = { size: 2, of: (text) => normalised(Float32Array.from(TOPICS, (words) => words.filter((word) => text.toLowerCase().includes(word)).length + 0.01)) }

describe('the record', () => {
  it('has one line for each id, and an alias never names two rules', () => {
    const names = guidelines.flatMap(({ id, aliases }) => [id, ...aliases])
    expect(new Set(names).size).toBe(names.length)
  })

  it('has a guide page behind each rule, and pictures of the two guides only', () => {
    expect(guidelines.filter(({ sources }) => sources.length === 0)).toEqual([])
    const hosts = new Set(guidelines.flatMap(({ figures }) => figures.map(({ url }) => new URL(url).host)))
    expect([...hosts].sort()).toEqual(['developer.apple.com', 'firebasestorage.googleapis.com', 'lh3.googleusercontent.com'])
  })

  it('has no tick or cross of Apple as a picture', () => {
    expect(guidelines.flatMap(({ figures }) => figures).filter(({ url }) => /(checkmark|crossout)@2x/.test(url))).toEqual([])
  })

  it('has a vector for each rule', async () => {
    const vectors = readVectors(await data('vectors.bin'))
    expect(guidelines.filter(({ id }) => vectors.of(id)?.length !== vectors.size)).toEqual([])
  })

  it('says for each rule to do first what our parts do with it', async () => {
    const adopted = new Set((await data('adopted.jsonl')).toString().split('\n').filter(Boolean).map((line) => (JSON.parse(line) as { id: string }).id))
    expect(guidelines.filter(({ id, level }) => level === 'first' && !adopted.has(id)).map(({ id }) => id)).toEqual([])
  })
})

describe('search by words', () => {
  it('finds a rule from its words', () => {
    expect(byWords.byMeaning).toBe(false)
    expect(byWords.find('inner corner radius').slice(0, 3).map(({ guideline }) => guideline.id)).toContain('both.nested-corners-concentric')
  })

  it('gives the best rules first for an empty question', () => {
    expect(byWords.find('', {}, 5).map(({ guideline }) => guideline.level)).toEqual(Array(5).fill('first'))
  })

  it('keeps each filter', () => {
    const found = byWords.find('button', { tier: 'apple', pictures: true, forUs: true }, 50).map(({ guideline }) => guideline)
    expect(found.length).toBeGreaterThan(5)
    expect(found.filter(({ tier, figures, level }) => tier !== 'apple' || figures.length === 0 || level === 'not-for-us')).toEqual([])
  })
})

describe('search by meaning', () => {
  const few = ['both.nested-corners-concentric', 'both.accent-for-main-action'].map(get)
  const vectors = new Map(few.map((guideline) => [guideline.id, vectorOf(guideline, twoTopics)]))

  it('keeps the vectors through a write and a read', () => {
    const again = readVectors(writeVectors(vectors, twoTopics.size))
    expect(few.map(({ id }) => again.of(id))).toEqual([...vectors.values()])
    expect(again.of('no such rule')).toBeUndefined()
  })

  it('ranks a rule of the same meaning first when no word is the same', () => {
    const search = guidelineSearch(few, { meaning: twoTopics, vectors: readVectors(writeVectors(vectors, twoTopics.size)) })
    expect(search.byMeaning).toBe(true)
    expect(search.find('yellow')[0]?.guideline.id).toBe('both.accent-for-main-action')
    expect(search.find('round')[0]?.guideline.id).toBe('both.nested-corners-concentric')
  })
})
