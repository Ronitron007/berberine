import type { WidgetContext } from 'berberine:widget'
import { isMainThread, workerData } from 'node:worker_threads'
import { z } from 'zod'
import { answerQuestions, openEngine } from './engine.ts'
import type { Level, Tier } from './lib/record.ts'
import { openPictures, type PictureAddress } from './lib/pictures.ts'
import { openInBrowser } from './browser.ts'
import type { FullRule, RuleCard } from './rules.ts'

const SLUG = 'guidelines'
const TITLE = 'Guidelines'
const ABOUT = 'The design rules of Apple and Material in one searchable place, with their pictures, and the parts of berberine in the look of today beside the new look. Use it to find a rule by meaning, or to put a rule in front of the user.'
const PAGE = 24
const AT_LEAST_ONE = 1

interface State {
  view: 'look' | 'rules'
  scene: string
  query: string
  topic: string
  from: '' | Tier
  level: '' | Level
  open: string
  count: number
}

const START: State = { view: 'look', scene: 'settings', query: '', topic: '', from: '', level: 'first', open: '', count: PAGE }

const PROGRAM = `root = Guidelines(s.shown, s.rules, s.total, s.rule, s.topics, s.byMeaning)
s = Query("get", {}, {shown: null, rules: null, total: null, rule: null, topics: null, byMeaning: null})
`

const show = z.object({
  view: z.enum(['look', 'rules']).optional().describe('look: the parts, today beside new. rules: the searchable rules.'),
  scene: z.enum(['settings', 'money', 'today', 'waiting', 'listen', 'talk']).optional().describe('The example widget in the view look.'),
  query: z.string().max(200).optional().describe('A question in plain words, such as "how big should a button be". Empty shows all, the best first.'),
  topic: z.string().max(40).optional().describe('One category, such as layout or typography. Empty shows each one.'),
  from: z.enum(['', 'both', 'apple', 'material']).optional().describe('Which guide has the rule.'),
  level: z.enum(['', 'first', 'next', 'later', 'not-for-us']).optional().describe('How soon the rule matters for our parts. Empty shows each rule that fits a widget.'),
  open: z.string().max(120).optional().describe('The id of one rule to open. Empty closes it.'),
  count: z.number().int().min(AT_LEAST_ONE).max(400).optional(),
})

const filters = ({ topic, from, level }: Pick<State, 'topic' | 'from' | 'level'>) => ({
  ...(topic !== '' && { category: topic }), ...(from !== '' && { tier: from }), ...(level === '' ? { forUs: true } : { level }),
})

interface Shown { shown: State, rules: RuleCard[], total: number, rule: FullRule | null, topics: { name: string, count: number | null }[], byMeaning: boolean }

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const engine = openEngine()
  const pictures = openPictures()
  ctx.effect(() => engine.stop, 'guidelines engine')
  ctx.widgets.register({
    slug: SLUG,
    title: TITLE,
    about: ABOUT,
    catalog: 'guidelines@1',
    program: PROGRAM,
    window: { layer: 'normal', width: 860, height: 640, resizable: true, icon: { lucide: 'ruler' }, color: '#F2B705' },
    initialState: START,
    timeoutMs: 20_000,
    actions: [
      {
        name: 'get', kind: 'query', timeoutMs: 20_000,
        description: 'Give what the window shows now: the view, the search, the rules found, and the open rule.',
        handler: async (_args, w): Promise<Shown> => {
          const shown: State = { ...START, ...w.state }
          const found = await engine.ask({ kind: 'find', query: shown.query, filters: filters(shown), limit: shown.count })
          const rule = shown.open === '' ? null : await engine.ask({ kind: 'rule', id: shown.open })
          return { shown, ...found, rule }
        },
      },
      {
        name: 'find', kind: 'query', timeoutMs: 20_000,
        description: 'Search the 1,133 rules by meaning and give the best ones, with no change in the window. Read one in full with rule.',
        args: z.object({ query: z.string().max(200), topic: z.string().max(40).default(''), from: z.enum(['', 'both', 'apple', 'material']).default(''), level: z.enum(['', 'first', 'next', 'later', 'not-for-us']).default('').describe('Empty leaves out the rules that are not for us, such as those for phones.'), limit: z.number().int().min(AT_LEAST_ONE).max(50).default(8) }),
        handler: async (args): Promise<{ rules: RuleCard[], total: number }> => {
          const { rules, total } = await engine.ask({ kind: 'find', query: args.query, filters: filters(args), limit: args.limit })
          return { rules, total }
        },
      },
      {
        name: 'rule', kind: 'query', timeoutMs: 20_000,
        description: 'Give one rule in full by its id: what each guide says, our pick, the numbers, the pictures, and what the new look does with it.',
        args: z.object({ id: z.string().min(1).max(120) }),
        handler: async ({ id }): Promise<FullRule> => {
          const rule = await engine.ask({ kind: 'rule', id })
          if (rule === null) throw new Error(`there is no rule "${id}": use find`)
          return rule
        },
      },
      {
        name: 'show', kind: 'mutation',
        description: 'Change what the window shows: search, filter, open one rule, or pick the example widget. Send only the fields to change.',
        args: show,
        handler: async (change, w): Promise<{ view: string, open: string }> => {
          const known = Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined))
          const isNewSearch = ['query', 'topic', 'from', 'level'].some((field) => field in known)
          const closesRule = isNewSearch || 'view' in known || 'scene' in known
          const { view, open } = await w.update((state) => ({ ...START, ...state, ...(isNewSearch && { count: PAGE }), ...(closesRule && { open: '' }), ...known }))
          return { view, open }
        },
      },
      {
        name: 'picture', kind: 'query', timeoutMs: 45_000,
        description: 'Give one picture of a rule as a data URL. The page uses it.',
        args: z.object({ url: z.url().max(600), size: z.enum(['small', 'large']) }),
        handler: async ({ url, size }): Promise<{ data: string }> => {
          const type = await engine.ask({ kind: 'address', url })
          if (type !== 'image' && type !== 'video') throw new Error('no rule has this picture')
          return { data: await pictures.data({ url, type } satisfies PictureAddress, size) }
        },
      },
      {
        name: 'visit', kind: 'mutation',
        description: 'Open the page of a guide in the browser of the user. Only when the user asks.',
        args: z.object({ url: z.url().max(600) }),
        handler: async ({ url }): Promise<{ opened: string }> => {
          if (await engine.ask({ kind: 'address', url }) !== 'page') throw new Error('no rule comes from this page')
          await openInBrowser(url)
          return { opened: url }
        },
      },
    ],
  })
}

if (!isMainThread && (workerData as { guidelines?: unknown } | null)?.guidelines === true) answerQuestions()
