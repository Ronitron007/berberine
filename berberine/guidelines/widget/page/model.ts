import { z } from 'zod'

const guide = z.enum(['apple', 'material'])
const figure = z.object({ guide, type: z.string(), url: z.string(), dark: z.string().optional(), verdict: z.string().optional(), from: z.string() })
const card = z.object({ id: z.string(), rule: z.string(), category: z.string(), from: z.enum(['both', 'apple', 'material']), level: z.string(), state: z.string(), picture: figure.nullable() })
const full = card.extend({
  why: z.string(), appleSays: z.string(), materialSays: z.string(), pick: z.string(), pickWhy: z.string(), contradicts: z.boolean(),
  numbers: z.array(z.object({ guide, what: z.string(), value: z.union([z.number(), z.string()]), unit: z.string().optional(), bound: z.string().optional() })),
  sources: z.array(z.object({ guide, page: z.string(), url: z.string() })),
  figures: z.array(figure), change: z.string(), levelWhy: z.string(), check: z.string(),
})
const shown = z.object({ view: z.enum(['look', 'rules']), scene: z.string(), query: z.string(), topic: z.string(), from: z.string(), level: z.string(), open: z.string(), count: z.number() })

export const guidelinesProps = z.object({
  shown: shown.nullable(),
  rules: z.array(card).nullable(),
  total: z.number().nullable(),
  rule: full.nullable(),
  topics: z.array(z.object({ name: z.string(), count: z.number().nullable() })).nullable(),
  byMeaning: z.boolean().nullable(),
})

export type Figure = z.infer<typeof figure>
export type Card = z.infer<typeof card>
export type Full = z.infer<typeof full>
export type Shown = z.infer<typeof shown>
export type GuidelinesData = z.infer<typeof guidelinesProps>
export type Show = (change: Partial<Shown>) => void

const TOPIC_NAMES: Record<string, string> = {
  'component-styling': 'How parts look', 'layout': 'Layout', 'typography': 'Text', 'color': 'Colour', 'depth': 'Depth', 'motion': 'Motion', 'states': 'States',
  'icons-images': 'Icons and pictures', 'words': 'Words', 'data': 'Charts and tables', 'structure': 'Windows and menus', 'controls': 'Which control', 'flow': 'Steps and feedback', 'input': 'Mouse and keys', 'access': 'Access',
}
export const topicName = (topic: string): string => TOPIC_NAMES[topic] ?? topic
export const guideName = (from: string): string => from === 'both' ? 'Both guides' : from === 'apple' ? 'Apple' : 'Material'

export const VERDICTS: Record<string, string> = { do: 'Do this', dont: 'Not this', caution: 'With care' }
export const pictureName = ({ guide: from, verdict }: Figure): string => `${VERDICTS[verdict ?? ''] ?? 'Picture'}, from ${guideName(from)}`

export interface StateName { label: string, tone: 'success' | 'secondary' | 'warning' }
const STATE_NAMES: Record<string, StateName> = {
  next: { label: 'In the new look', tone: 'success' }, today: { label: 'Already true', tone: 'secondary' }, checked: { label: 'Held by the checker', tone: 'secondary' },
  guide: { label: 'For the agent guide', tone: 'secondary' }, part: { label: 'Needs a code change', tone: 'warning' }, open: { label: 'Your choice', tone: 'warning' },
}
export const stateName = (state: string): StateName | undefined => STATE_NAMES[state]
