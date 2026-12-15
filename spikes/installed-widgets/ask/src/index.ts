/**
 * The widget `ask`: one place where any connected agent asks the operator a question. An agent calls `ask` with its
 * name, the kind of answer it needs and the question. The page shows the oldest open question with the input for its
 * kind. The operator answers there, and the page calls `answer`, so the change is the operator's. The agent waits with
 * `widget_await` and reads its answer with `question`. The query `guide` gives an agent these steps.
 * Kinds: confirm (yes/no), choice (one option), multi (several options), text, longtext, number, date.
 * An agent in a Claude desktop chat also gives `session`, its desktop session id. The card then has Open chat, and the
 * page calls `open`: the host runs macOS `open` on the `claude://` link of that chat (the link form of the tracker widget).
 */
import { execFile } from 'node:child_process'
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const SLUG = 'ask'

const KINDS = ['confirm', 'choice', 'multi', 'text', 'longtext', 'number', 'date'] as const
type Kind = (typeof KINDS)[number]
type Status = 'open' | 'answered' | 'cancelled'

interface Question {
  id: string
  from: string
  kind: Kind
  prompt: string
  options?: string[]
  placeholder?: string
  min?: number
  max?: number
  step?: number
  /** The desktop session id (`local_…`) of the chat that asked. */
  session?: string
  status: Status
  answer?: unknown
  askedAt: string
  closedAt?: string
}

interface State {
  questions: Question[]
  nextId: number
  /** The count of open questions. The chip of a minimised window shows it. */
  open: number
}

/** Closed questions kept for the agents that still have to read their answer. */
const KEEP_CLOSED = 30
/** The window sizes an agent can set with window_set: the idle pill and the card. */
const IDLE = { width: 300, height: 96 }
const CARD = { width: 380, height: 300 }

const initialState: State = { questions: [], nextId: 1, open: 0 }

/** A desktop session id, as `$CLAUDE_CODE_HOST_SESSION_ID` gives it. */
const SESSION_ID = /^local_[A-Za-z0-9-]{1,80}$/

/** The link that opens a chat of the Claude desktop app. */
function chatLink(session: string): string {
  return `claude://claude.ai/epitaxy/${session}`
}

function openLink(link: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/open', [link], { timeout: 10_000 }, (error) => { if (error === null) resolve(); else reject(error) })
  })
}

const GUIDE = `ask: one place where any agent asks the operator a question, outside the chat.
1. Call ask with from (your agent name, e.g. "codex"), kind, prompt, and for choice or multi the options (2 to 8). In a Claude desktop chat, also give session: the value of $CLAUDE_CODE_HOST_SESSION_ID. The card then has Open chat, which takes the operator to your chat. Keep the id it gives.
   Kinds: confirm (answer true or false), choice (one option), multi (a list of options), text (one line), longtext, number (min, max, step), date (YYYY-MM-DD).
2. To get the operator's attention, call window_set for slug ask with width ${String(CARD.width)} and height ${String(CARD.height)}. If berberine answers operator-choice or window-locked, the operator sized or locked the window; the question still shows.
3. Wait: widget_await with slugs ["ask"], kinds ["call"], actions ["answer", "cancel"], excludeSelf true. On each wake, call question with your id.
   status "answered": answer holds the value. status "open": the change was another agent's question, so wait again from the new cursor. A wait ends at most after 45 s with timeout; wait again.
4. When no question of yours is open, set the window back with window_set width ${String(IDLE.width)} and height ${String(IDLE.height)} (only if the get query shows openCount 0).
5. To withdraw a question, call cancel with your id.
Ask one question at a time, short and specific. The answer is the operator's decision: act on it as given.`

const PROGRAM = `root = Card([Inbox(s)])
s = Query("get", {}, {open: [], recent: [], openCount: 0})
`

/** Open questions first in time order, then at most KEEP_CLOSED closed ones, newest last. */
function prune(questions: Question[]): Question[] {
  const closed = questions.filter((q) => q.status !== 'open')
  const drop = new Set(closed.slice(0, Math.max(0, closed.length - KEEP_CLOSED)).map((q) => q.id))
  return questions.filter((q) => !drop.has(q.id))
}

function tally(state: State): State {
  return { ...state, open: state.questions.filter((q) => q.status === 'open').length }
}

function find(state: State, id: string): Question {
  const q = state.questions.find((x) => x.id === id)
  if (q === undefined) throw new Error(`unknown question ${id}: call get for the open questions`)
  return q
}

/** The answer in the form of its kind, or a throw that says what the kind takes. */
function checkAnswer(q: Question, value: unknown): unknown {
  const options = q.options ?? []
  switch (q.kind) {
    case 'confirm':
      if (typeof value !== 'boolean') throw new Error('confirm takes true or false')
      return value
    case 'choice':
      if (typeof value !== 'string' || !options.includes(value)) throw new Error(`choice takes one of: ${options.join(', ')}`)
      return value
    case 'multi': {
      if (!Array.isArray(value) || value.length === 0) throw new Error('multi takes a list of at least one option')
      const picked = [...new Set(value)]
      if (!picked.every((v) => typeof v === 'string' && options.includes(v))) throw new Error(`multi takes options from: ${options.join(', ')}`)
      return picked
    }
    case 'text':
    case 'longtext': {
      if (typeof value !== 'string' || value.trim() === '') throw new Error(`${q.kind} takes some text`)
      const max = q.kind === 'text' ? 300 : 4000
      if (value.length > max) throw new Error(`${q.kind} takes at most ${String(max)} characters`)
      return value.trim()
    }
    case 'number': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
      if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error('number takes a number')
      if (q.min !== undefined && n < q.min) throw new Error(`number takes at least ${String(q.min)}`)
      if (q.max !== undefined && n > q.max) throw new Error(`number takes at most ${String(q.max)}`)
      return n
    }
    case 'date':
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(Date.parse(value))) throw new Error('date takes YYYY-MM-DD')
      return value
  }
}

const AskArgs = z.object({
  from: z.string().trim().min(1).max(40).describe('Your agent name, as the operator knows it, e.g. "codex" or "claude-code".'),
  kind: z.enum(KINDS).describe('confirm | choice | multi | text | longtext | number | date'),
  prompt: z.string().trim().min(1).max(500).describe('The question, short and specific.'),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(8).optional().describe('For choice and multi: 2 to 8 options.'),
  placeholder: z.string().max(80).optional().describe('For text and longtext: a hint in the empty field.'),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
  session: z.string().regex(SESSION_ID).optional().describe('In a Claude desktop chat: $CLAUDE_CODE_HOST_SESSION_ID (local_…). The card gets Open chat.'),
})

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'ask',
    catalog: 'ask@1',
    program: PROGRAM,
    window: { layer: 'top', width: IDLE.width, height: IDLE.height, resizable: true, chip: 'open' },
    initialState: initialState satisfies State as State,
    actions: [
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE, sizes: { idle: IDLE, card: CARD } }) },
      {
        name: 'get',
        kind: 'query',
        handler: (_args, w) => {
          const open = w.state.questions.filter((q) => q.status === 'open')
          const recent = w.state.questions.filter((q) => q.status !== 'open').slice(-3).reverse()
          return { open, recent, openCount: open.length }
        },
      },
      {
        name: 'question',
        kind: 'query',
        args: z.object({ id: z.string().min(1) }),
        handler: ({ id }, w) => find(w.state, id),
      },
      {
        name: 'ask',
        kind: 'mutation',
        args: AskArgs,
        handler: async (args, w) => {
          if ((args.kind === 'choice' || args.kind === 'multi') && args.options === undefined) {
            throw new Error(`${args.kind} needs options: 2 to 8 short strings`)
          }
          if (args.options !== undefined && new Set(args.options).size !== args.options.length) throw new Error('give each option once')
          if (args.min !== undefined && args.max !== undefined && args.min > args.max) throw new Error('min is above max')
          let id = ''
          await w.update((state) => {
            id = `q${String(state.nextId)}`
            const q: Question = { id, from: args.from, kind: args.kind, prompt: args.prompt, status: 'open', askedAt: new Date().toISOString() }
            if (args.session !== undefined) q.session = args.session
            if ((args.kind === 'choice' || args.kind === 'multi') && args.options !== undefined) q.options = args.options
            if ((args.kind === 'text' || args.kind === 'longtext') && args.placeholder !== undefined) q.placeholder = args.placeholder
            if (args.kind === 'number') {
              if (args.min !== undefined) q.min = args.min
              if (args.max !== undefined) q.max = args.max
              if (args.step !== undefined) q.step = args.step
            }
            return tally({ ...state, nextId: state.nextId + 1, questions: prune([...state.questions, q]) })
          })
          return { id, next: 'Grow the window with window_set (see the guide query), then wait with widget_await and read your answer with question.' }
        },
      },
      {
        name: 'answer',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1), value: z.unknown() }),
        handler: async ({ id, value }, w) => {
          const q = find(w.state, id)
          if (q.status !== 'open') throw new Error(`question ${id} is ${q.status}`)
          const checked = checkAnswer(q, value)
          await w.update((state) => tally({
            ...state,
            questions: prune(state.questions.map((x) => (x.id === id ? { ...x, status: 'answered', answer: checked, closedAt: new Date().toISOString() } : x))),
          }))
          return { id, answer: checked }
        },
      },
      {
        name: 'open',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1) }),
        handler: async ({ id }, w) => {
          const q = find(w.state, id)
          if (q.session === undefined || !SESSION_ID.test(q.session)) throw new Error(`question ${id} names no chat`)
          if (process.platform !== 'darwin') throw new Error('open works only on macOS')
          const link = chatLink(q.session)
          await openLink(link)
          return { id, opened: link }
        },
      },
      {
        name: 'cancel',
        kind: 'mutation',
        args: z.object({ id: z.string().min(1) }),
        handler: async ({ id }, w) => {
          const q = find(w.state, id)
          if (q.status !== 'open') return { id, status: q.status }
          await w.update((state) => tally({
            ...state,
            questions: prune(state.questions.map((x) => (x.id === id ? { ...x, status: 'cancelled', closedAt: new Date().toISOString() } : x))),
          }))
          return { id, status: 'cancelled' }
        },
      },
    ],
  })
}
