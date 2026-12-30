import type { Figure, Guideline, Level, Measure, Source, Tier } from './lib/record.ts'

export interface Adopted { id: string, state: string, change: string, where: string }
export interface RuleCard { id: string, rule: string, category: string, from: Tier, level: Level | '', state: string, picture: Figure | null }
export interface FullRule extends RuleCard {
  why: string
  appleSays: string
  materialSays: string
  pick: string
  pickWhy: string
  contradicts: boolean
  numbers: Measure[]
  sources: Source[]
  figures: Figure[]
  change: string
  levelWhy: string
  check: string
}

const leadingPicture = ({ figures }: Guideline): Figure | null => figures.find(({ verdict, type }) => verdict === 'do' && type === 'image') ?? figures.find(({ type }) => type === 'image') ?? figures[0] ?? null

export const cardOf = (guideline: Guideline, adopted: Adopted | undefined): RuleCard => ({
  id: guideline.id, rule: guideline.rule, category: guideline.category, from: guideline.tier, level: guideline.level ?? '', state: adopted?.state ?? '', picture: leadingPicture(guideline),
})

export const fullRule = (guideline: Guideline, adopted: Adopted | undefined): FullRule => ({
  ...cardOf(guideline, adopted),
  why: guideline.why, appleSays: guideline.apple_says ?? '', materialSays: guideline.material_says ?? '', pick: guideline.pick ?? '', pickWhy: guideline.pick_why ?? '',
  contradicts: guideline.agreement === 'contradict', numbers: guideline.numbers, sources: guideline.sources, figures: guideline.figures,
  change: adopted?.change ?? '', levelWhy: guideline.level_why ?? '', check: guideline.check,
})
