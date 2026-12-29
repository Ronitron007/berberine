export type Tier = 'both' | 'apple' | 'material'
export type Level = 'first' | 'next' | 'later' | 'not-for-us'
export type Guide = 'apple' | 'material'
export interface Source { guide: Guide; page: string; url: string }
export interface Figure { guide: Guide; type: string; url: string; dark?: string; poster?: string; verdict?: string; from: string }
export interface Measure { guide: Guide; what: string; value: number | string; unit?: string; bound?: string }
export interface Guideline {
  id: string
  tier: Tier
  rule: string
  why: string
  category: string
  also: string[]
  topic: string
  parts: string[]
  agreement?: string
  apple_says?: string
  material_says?: string
  pick?: string
  pick_why?: string
  numbers: Measure[]
  strength: 'must' | 'should' | 'may'
  check: string
  fit: string
  note?: string
  aliases: string[]
  sources: Source[]
  figures: Figure[]
  asks?: string[]
  lives_in?: string
  look?: number
  use?: number
  cost?: number
  points?: number
  level?: Level
  level_why?: string
}

export const parseGuidelines = (text: string): Guideline[] => text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Guideline)
