import { inCall } from './facts.mjs'

const SECOND_MS = 1_000
const MINUTE_MS = 60 * SECOND_MS
const HOUR_MS = 60 * MINUTE_MS
export const DAY_MS = 24 * HOUR_MS
const SOON_MS = MINUTE_MS
const ALL_AT_ONCE_MS = SECOND_MS
const SHOWN_LIMIT_MS = MINUTE_MS
const TEST_SLUG = /(?:^|-)test\d*(?:-|$)/u
const OPEN_TOOLS = new Set(['window_set', 'widget_turn_on'])

export const isTestWidget = (slug) => TEST_SLUG.test(slug)

const isOpen = ({ event, did, on, isNew, result }) => (event === 'window' && did === 'open') || (event === 'turned' && on === true) || (event === 'changed' && isNew === true && result === 'ok')
const isClose = ({ event, did, on }) => (event === 'window' && did === 'minimise') || (event === 'turned' && on === false)
const isChange = ({ event, result }) => event === 'changed' && result === 'ok'

function newestAsk(chat, at, onlyTurnStarts) {
  return chat.asks.findLast((ask) => ask.at <= at && (!onlyTurnStarts || ask.startsTurn))
}

function callOf(chats, fact, accepts) {
  for (const chat of chats) {
    const call = chat.calls.find((item) => accepts(item) && inCall(item, fact))
    if (call !== undefined) return { chat, call }
  }
  return undefined
}

function groupBy(items, keyOf) {
  const groups = new Map()
  for (const item of items) {
    const key = keyOf(item)
    if (groups.has(key)) groups.get(key).push(item)
    else groups.set(key, [item])
  }
  return groups
}

const isInstall = ({ tool, ok }) => ok && (tool === 'widget_install' || tool === 'widget_reload')

function madeWidgets(facts, chats, screenFrom) {
  const changes = groupBy(facts.filter(isChange), ({ widget }) => widget)
  const shown = groupBy(facts.filter(({ event }) => event === 'shown'), ({ widget }) => widget)
  return facts.filter((fact) => isChange(fact) && fact.isNew).map((made) => {
    const all = (changes.get(made.widget) ?? []).filter(({ at }) => at >= made.at)
    const asked = all.filter(({ at }) => at - made.at < DAY_MS).map((change) => {
      const found = callOf(chats, change, isInstall)
      return { at: change.at, call: found?.call, ask: found && newestAsk(found.chat, found.call.from, false), turn: found && newestAsk(found.chat, found.call.from, true) }
    })
    const [first] = asked
    const onScreen = shown.get(made.widget)?.find(({ at }) => at >= (first?.call?.from ?? made.at) && at - made.at < SHOWN_LIMIT_MS)?.at
    const end = made.at >= screenFrom ? onScreen : first?.call?.to
    return { widget: made.widget, at: made.at, asked, wait: first?.turn === undefined || end === undefined ? undefined : end - first.turn.at }
  })
}

function visibility(facts) {
  const steps = groupBy(facts.filter((fact) => fact.event === 'shown' || fact.event === 'removed' || isClose(fact)), ({ widget }) => widget)
  return (widget, at) => steps.get(widget)?.findLast((step) => step.at <= at)?.event === 'shown'
}

function existingWaits(facts, chats, screenFrom, isCounted) {
  const isOnScreen = visibility(facts)
  const shown = facts.filter(({ event }) => event === 'shown')
  const acted = groupBy(facts.filter(({ event }) => event === 'acted'), ({ widget }) => widget)
  const makes = facts.filter((fact) => isChange(fact) && fact.isNew)
  const momentOf = (call) => {
    if (!call.ok || call.widget === undefined || !isCounted(call.widget)) return undefined
    if (OPEN_TOOLS.has(call.tool)) {
      if (call.tool === 'window_set' && !call.opens) return undefined
      if (call.from < screenFrom || isOnScreen(call.widget, call.from)) return call.to
      return shown.find((fact) => fact.widget === call.widget && fact.at >= call.from && fact.at - call.to < SHOWN_LIMIT_MS)?.at
    }
    if (call.tool !== 'widget_call' || !isOnScreen(call.widget, call.from)) return undefined
    return acted.get(call.widget)?.some(({ at }) => at > call.to - MINUTE_MS && at <= call.to + SECOND_MS) ? call.to : undefined
  }
  return chats.flatMap((chat) => [...groupBy(chat.calls, ({ from }) => newestAsk(chat, from, true)?.at)].flatMap(([askedAt, calls]) => {
    if (askedAt === undefined) return []
    if (calls.some((call) => isInstall(call) && makes.some((made) => inCall(call, made)))) return []
    const moments = calls.map(momentOf).filter((at) => at !== undefined)
    return moments.length === 0 ? [] : [{ at: askedAt, wait: Math.min(...moments) - askedAt }]
  }))
}

function agentOpens(facts) {
  const closes = facts.filter((fact) => isClose(fact) && fact.by === 'user')
  const isAlone = (close) => !closes.some((other) => other.widget !== close.widget && Math.abs(other.at - close.at) <= ALL_AT_ONCE_MS)
  return facts.filter((fact) => isOpen(fact) && fact.by === 'agent').map((open) => ({
    at: open.at,
    closedSoon: closes.some((close) => close.widget === open.widget && close.at >= open.at && close.at - open.at <= SOON_MS && isAlone(close)),
  }))
}

function weekOf(at) {
  const day = new Date(at)
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - (day.getDay() + 6) % 7)
  return day.getTime()
}

function middle(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

export function spread(values) {
  return values.length === 0 ? { count: 0 } : { count: values.length, value: middle(values), highest: Math.max(...values) }
}

export const share = (part, all) => all === 0 ? { count: 0 } : { count: all, value: part / all }

export function prepare({ facts, eventsFrom, chats, now, builtIn }) {
  const screenFrom = facts.find(({ event }) => event === 'shown')?.at ?? Infinity
  const isCounted = (widget) => !builtIn.has(widget) && !isTestWidget(widget)
  const counts = ({ widget, by }) => by !== 'app' && isCounted(widget)
  const screen = facts.filter(({ widget }) => isCounted(widget))
  const kept = facts.filter(counts)
  return {
    now,
    eventsFrom,
    screenFrom,
    kept,
    made: madeWidgets([...kept, ...screen.filter(({ event }) => event === 'shown')], chats, screenFrom),
    waits: existingWaits(screen, chats, screenFrom, isCounted),
    opens: agentOpens(kept),
    leftOut: new Set(facts.filter((fact) => fact.event === 'changed' && !counts(fact)).map(({ widget }) => widget)).size,
  }
}

export function numbersOf({ now, eventsFrom, screenFrom, kept, made, waits, opens }, from, to) {
  const inPeriod = ({ at }) => at >= from && at < to
  const madeHere = made.filter(inPeriod)
  const ended = (ms) => madeHere.filter(({ at }) => at + ms <= now)
  const hour = ended(HOUR_MS).map(({ at, asked }) => asked.filter((change) => change.at - at < HOUR_MS))
  const known = hour.filter((changes) => changes.every(({ ask }) => ask !== undefined))
  const facts = kept.filter(inPeriod)
  const changes = groupBy(facts.filter(isChange), ({ widget }) => widget)
  const weeks = [...changes.values()].map((items) => new Set(items.map(({ at }) => weekOf(at))).size)
  const again = ended(14 * DAY_MS).filter(({ at }) => at >= screenFrom)
  const cameBack = again.filter(({ widget, at }) => kept.some((fact) => fact.event === 'used' && fact.widget === widget && fact.at >= at + 7 * DAY_MS && fact.at < at + 14 * DAY_MS))
  const hasEvents = to > eventsFrom
  const header = {}
  for (const { event, did, on, by } of facts) {
    const kind = event === 'window' ? did : event === 'turned' ? on ? 'turn on' : 'turn off' : undefined
    if (kind === undefined) continue
    header[kind] ??= { user: 0, agent: 0 }
    header[kind][by] += 1
  }
  const askCount = (items) => new Set(items.map(({ ask }) => ask.at)).size
  const askedDay = ended(DAY_MS).filter(({ asked }) => asked.every(({ ask }) => ask !== undefined))
  const opensHere = opens.filter((open) => inPeriod(open) && open.at >= eventsFrom)
  return {
    'fast.existing': spread(waits.filter(inPeriod).map(({ wait }) => wait)),
    'fast.new': spread(madeHere.filter(({ wait }) => wait !== undefined).map(({ wait }) => wait)),
    'right.asks': spread(askedDay.map(({ asked }) => askCount(asked))),
    'right.hour': spread(hour.map(({ length }) => length)),
    'right.own_changes': spread(known.map((items) => items.length - askCount(items))),
    'right.closed_soon': share(opensHere.filter(({ closedSoon }) => closedSoon).length, opensHere.length),
    'right.header': hasEvents ? { count: Object.values(header).reduce((sum, { user, agent }) => sum + user + agent, 0), kinds: header } : { count: 0 },
    'sticks.made': { count: madeHere.length, value: madeHere.length },
    'sticks.weeks': { ...share(weeks.filter((count) => count >= 2).length, weeks.length), changes: facts.filter(isChange).length },
    'sticks.again': share(cameBack.length, again.length),
  }
}

export function lastWeeks(now, count) {
  const starts = [weekOf(now)]
  while (starts.length < count) starts.unshift(weekOf(starts[0] - 1))
  return starts.map((from, at) => ({ from, to: starts[at + 1] ?? now }))
}
