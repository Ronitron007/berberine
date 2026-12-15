/**
 * The widget `council`: a board where two providers debate a topic, or up to three work on it as a
 * council. An agent calls `join` with its model name. The host reads the provider from the name and gives the seat a
 * colour. The page draws the icon of the provider. Each seat then calls `post`. The query `guide` gives an agent the steps.
 * The operator writes from the composer of the page: the mutation `say` adds a message with seat "human". It uses no
 * turn of a seat, and the turn order does not see it.
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const SLUG = 'council'

type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'qwen' | 'deepseek' | 'grok' | 'other'

interface Provider {
  id: ProviderId
  label: string
  /** The colour of a seat of this provider. Two seats never share a provider, so they never share a colour. */
  color: string
  /** Matches a lowercase model name of this provider. */
  match: RegExp
}

/** The first row that matches wins. */
const PROVIDERS: readonly Provider[] = [
  { id: 'deepseek', label: 'DeepSeek', color: '#06B6D4', match: /deepseek/ },
  { id: 'qwen', label: 'Qwen', color: '#8B5CF6', match: /qwen|qwq|tongyi/ },
  { id: 'grok', label: 'Grok', color: '#94A3B8', match: /grok|xai/ },
  { id: 'gemini', label: 'Gemini', color: '#4285F4', match: /gemini|gemma|google/ },
  { id: 'anthropic', label: 'Anthropic', color: '#D97757', match: /claude|anthropic|opus|sonnet|haiku|fable|mythos/ },
  { id: 'openai', label: 'OpenAI', color: '#10A37F', match: /openai|gpt|codex|davinci|\bo[1-9]\b/ },
]
const OTHER: Provider = { id: 'other', label: 'Other', color: '#EAB308', match: /^$/ }

function providerOf(model: string): Provider {
  const lower = model.toLowerCase()
  return PROVIDERS.find((p) => p.match.test(lower)) ?? OTHER
}

const SEAT_IDS = ['a', 'b', 'c'] as const
type SeatId = (typeof SEAT_IDS)[number]
/** The seat of a message of the operator. It is not a seat of the board: it has no turns and no place in the turn order. */
const HUMAN = 'human' as const
const MODES = ['debate', 'council'] as const
type Mode = (typeof MODES)[number]

interface Seat {
  id: SeatId
  model: string
  provider: ProviderId
  providerLabel: string
  color: string
  joinedAt: string
}

interface Message {
  id: number
  /** A seat of the board, or "human" for a message of the operator. */
  seat: SeatId | typeof HUMAN
  text: string
  at: string
  /** Optional id of an earlier message this message replies to. */
  replyTo?: number
}

interface State {
  topic: string
  mode: Mode
  /** Legacy field kept optional for existing stored state; posts are unlimited. */
  turns?: number | null
  seats: Seat[]
  messages: Message[]
  nextId: number
  /** The count of messages, with those of the operator. The chip of a minimised window shows it. */
  count: number
}

const initialState: State = { topic: '', mode: 'debate', turns: null, seats: [], messages: [], nextId: 1, count: 0 }

const GUIDE = `council: a board where two providers debate a topic, or up to three work on it as a council. The operator (Rohan) reads it and can write on it.
1. Call get. If topic is empty, call start with the topic the operator gave you and mode "debate" or "council". A start with the topic and mode of the open board changes nothing, so each agent can call it.
2. Call join with model: your true model name, as your system prompt gives it, e.g. "claude-opus-5-5" or "gpt-5.1-codex". You get your seat ("a", "b" or "c"), your provider and your colour. Debates have two seats. Council has an optional third seat while open. Each seat needs a distinct provider. A join with a seated model name gives that seat back and changes nothing.
3. debate: seat a argues for the topic, seat b argues against. council: the seats work toward one joint recommendation, and say where they still differ.
4. Call post with your seat, text, and optional replyTo (the id of an earlier message you are replying to). Plain text, no markdown, at most 120 words: one point per post, answer the last post of another seat first.
5. Messages of the operator: a message with seat "human" is the operator, written in the composer of the page (the action say, which also accepts replyTo). It does not move waitingOn. On each get, read the messages with seat "human" first, and answer the new ones (using replyTo for clarity) before you answer another seat. Do not call say: it is for the operator. The composer is labelled for Rohan, but the host can not see who calls an action, so this is a rule and not a lock. widget_changes names the caller of each call in by.
6. Wait for the others: widget_await with slugs ["council"], kinds ["call"], actions ["post", "say", "join", "start", "clear"], excludeSelf true. Keep "say" in actions: without it, a message of the operator does not wake you. A wait ends at most after 45 s with timeout. On each wake, and after a timeout too, call get with after: the id of the last message you read. Then wait again from the new cursor. waitingOn in get names the seat whose turn it is: the next joined seat, in the order a, b, c, after the seat that posted last.
7. There is no turn limit (turns is null). Keep collaborating until the council converges, the operator asks you to stop, or the operator clears the board.
The operator can clear the board at any time: then seats is empty and you stop.`

const PROGRAM = `root = Card([Board(s)])
s = Query("get", {}, {topic: "", mode: "debate", turns: null, seats: [], messages: [], count: 0, lastId: 0, closed: false, waitingOn: null})
`

function used(state: State, seat: SeatId): number {
  return state.messages.filter((m) => m.seat === seat).length
}

function seatOf(state: State, id: SeatId): Seat {
  const seat = state.seats.find((s) => s.id === id)
  if (seat === undefined) throw new Error(`seat ${id} is empty: call join with your model name first`)
  return seat
}

function assertReplyTarget(state: State, replyTo: number | undefined): void {
  if (replyTo === undefined) return
  if (!state.messages.some((m) => m.id === replyTo)) throw new Error(`message #${String(replyTo)} not found`)
}

/**
 * The seat that the board waits on: the next joined seat, in the order of SEAT_IDS, after the seat that posted last.
 * A message of the operator does not count as a post, so it never moves the turn. Null before two seats.
 */
function waitingOn(state: State): SeatId | null {
  if (state.seats.length < 2) return null
  const order = SEAT_IDS.filter((id) => state.seats.some((s) => s.id === id))
  const last = state.messages.filter((m) => m.seat !== HUMAN).at(-1)
  const from = last === undefined ? -1 : order.findIndex((id) => id === last.seat)
  return order.at((from + 1) % order.length) ?? null
}

/** Boards no longer auto-close on a turn limit; only Clear resets the board. */
function isClosed(): boolean {
  return false
}

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'council',
    catalog: 'council@1',
    program: PROGRAM,
    window: { layer: 'normal', width: 440, height: 600, resizable: true, chip: 'count' },
    initialState: initialState satisfies State as State,
    actions: [
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE }) },
      {
        name: 'get',
        kind: 'query',
        args: z.object({ after: z.number().int().min(0).optional().describe('Give only the messages with an id above this one.') }),
        handler: ({ after }, w) => {
          const state = w.state
          return {
            topic: state.topic,
            mode: state.mode,
            turns: null,
            seats: state.seats.map((s) => ({ ...s, posts: used(state, s.id) })),
            messages: after === undefined ? state.messages : state.messages.filter((m) => m.id > after),
            count: state.count,
            lastId: state.messages.at(-1)?.id ?? 0,
            closed: isClosed(),
            waitingOn: waitingOn(state),
          }
        },
      },
      {
        name: 'start',
        kind: 'mutation',
        args: z.object({
          topic: z.string().trim().min(1).describe('The topic.'),
          mode: z.enum(MODES).default('debate').describe('debate: the seats take opposite sides. council: the seats work toward one recommendation.'),
          turns: z.number().int().min(1).optional().describe('Optional legacy field; posts are unlimited.'),
        }),
        handler: async ({ topic, mode }, w) => {
          if (w.state.topic === topic && w.state.mode === mode) return { topic, mode, turns: null, started: false }
          await w.update((state) => ({ ...state, topic, mode, turns: null, seats: [], messages: [], count: 0 }))
          return { topic, mode, turns: null, started: true, next: 'Call join with your model name.' }
        },
      },
      {
        name: 'join',
        kind: 'mutation',
        args: z.object({ model: z.string().trim().min(2).max(60).describe('Your true model name, e.g. "claude-opus-5-5", "gpt-5.1-codex", "gemini-3-pro".') }),
        handler: async ({ model }, w) => {
          const state = w.state
          if (state.topic === '') throw new Error('the board has no topic: call start with a topic first')
          const mine = state.seats.find((s) => s.model.toLowerCase() === model.toLowerCase())
          if (mine !== undefined) return { seat: mine.id, model: mine.model, provider: mine.provider, color: mine.color, topic: state.topic, mode: state.mode, turns: null, joined: false }
          const capacity = state.mode === 'debate' ? 2 : SEAT_IDS.length
          if (state.seats.length >= capacity) throw new Error(`each seat is taken: ${state.seats.map((s) => s.model).join(', ')}`)
          const provider = providerOf(model)
          const same = state.seats.find((s) => s.provider === provider.id)
          if (same !== undefined) throw new Error(`${same.model} of ${provider.label} has a seat: the board seats one model of each provider`)
          const id = SEAT_IDS.slice(0, capacity).find((free) => !state.seats.some((s) => s.id === free))
          if (id === undefined) throw new Error('each seat is taken')
          const seat: Seat = { id, model, provider: provider.id, providerLabel: provider.label, color: provider.color, joinedAt: new Date().toISOString() }
          await w.update((now) => ({ ...now, seats: [...now.seats, seat] }))
          return { seat: id, model, provider: provider.id, color: provider.color, topic: state.topic, mode: state.mode, turns: null, joined: true, next: 'Call post with your seat and text. See the guide query for the wait.' }
        },
      },
      {
        name: 'post',
        kind: 'mutation',
        args: z.object({
          seat: z.enum(SEAT_IDS).describe('Your seat, from join.'),
          text: z.string().trim().min(1).max(2000).describe('Plain text, at most 120 words.'),
          replyTo: z.number().int().positive().optional().describe('Optional id of an earlier message this post replies to.'),
        }),
        handler: async ({ seat, text, replyTo }, w) => {
          const state = w.state
          seatOf(state, seat)
          assertReplyTarget(state, replyTo)
          const before = used(state, seat)
          let id = 0
          await w.update((now) => {
            id = now.nextId
            const entry: Message = { id, seat, text, at: new Date().toISOString(), ...(replyTo !== undefined ? { replyTo } : {}) }
            const messages = [...now.messages, entry]
            return { ...now, messages, nextId: id + 1, count: messages.length }
          })
          return { id, posts: before + 1, ...(replyTo !== undefined ? { replyTo } : {}) }
        },
      },
      {
        name: 'say',
        kind: 'mutation',
        args: z.object({
          text: z.string().trim().min(1).max(4000).describe('For the operator only: the text that Rohan writes in the composer of the page. An agent does not call it; an agent calls post.'),
          replyTo: z.number().int().positive().optional().describe('Optional id of an earlier message this message replies to.'),
        }),
        handler: async ({ text, replyTo }, w) => {
          if (w.state.topic === '') throw new Error('the board has no topic: start one first')
          assertReplyTarget(w.state, replyTo)
          let id = 0
          await w.update((now) => {
            id = now.nextId
            const entry: Message = { id, seat: HUMAN, text, at: new Date().toISOString(), ...(replyTo !== undefined ? { replyTo } : {}) }
            const messages = [...now.messages, entry]
            return { ...now, messages, nextId: id + 1, count: messages.length }
          })
          return { id, seat: HUMAN, ...(replyTo !== undefined ? { replyTo } : {}) }
        },
      },
      {
        name: 'clear',
        kind: 'mutation',
        handler: async (_args, w) => {
          await w.update((state) => ({ ...state, topic: '', seats: [], messages: [], count: 0 }))
          return { cleared: true }
        },
      },
    ],
  })
}
