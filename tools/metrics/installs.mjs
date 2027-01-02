import { readFile } from 'node:fs/promises'
import { DAY_MS, lastWeeks, numbersOf, prepare, share, spread } from './numbers.mjs'

const WEEKS = 8
const DAYS = 14
const SLOW_MS = 1_000
const SAME_TASK_MS = 10 * 60_000
const SHOWN_LIMIT_MS = 60_000
const BUILD_TOOLS = new Set(['widget_install', 'widget_reload'])
const FROM_CHATS = new Set(['fast.existing', 'fast.new', 'right.asks', 'right.own_changes'])

export async function ownInstall(file) {
  const text = await readFile(file, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '{}'
    throw error
  })
  return JSON.parse(text).install?.id
}

function linesByInstall(rows) {
  const installs = new Map()
  for (const { install, line } of rows) {
    const { time, ...item } = JSON.parse(line)
    if (!installs.has(install)) installs.set(install, [])
    installs.get(install).push({ ...item, at: Date.parse(time) })
  }
  return [...installs].map(([install, lines]) => ({ install, lines: lines.sort((a, b) => a.at - b.at) }))
}

function firstCallOfTask(calls, made) {
  return calls.filter(({ run: of, at }) => of === made.run && at <= made.at).reduceRight((first, { at }) => first - at <= SAME_TASK_MS ? at : first, made.at)
}

function firstCallWaits({ lines }, { made }) {
  const calls = lines.filter(({ kind }) => kind === 'call')
  return made.flatMap(({ widget, at }) => {
    const change = lines.find((line) => line.event === 'changed' && line.isNew === true && line.widget === widget && line.at === at)
    const build = calls.findLast((call) => BUILD_TOOLS.has(call.tool) && call.run === change?.run && (call.widget ?? widget) === widget && call.at <= at)
    const shown = lines.find((line) => line.event === 'shown' && line.widget === widget && line.at >= build?.at && line.at - at < SHOWN_LIMIT_MS)
    return shown === undefined ? [] : [{ at, wait: shown.at - firstCallOfTask(calls, change) }]
  })
}

function prepareInstall(one, { now, builtIn }) {
  const facts = one.lines.filter(({ kind }) => kind === 'event')
  const prepared = prepare({ facts, eventsFrom: one.lines[0].at, chats: [], now, builtIn })
  const ofInstall = (item) => ({ ...item, widget: `${one.install} ${item.widget}` })
  return {
    lines: one.lines,
    prepared: { ...prepared, screenFrom: one.lines[0].at, kept: prepared.kept.map(ofInstall), made: prepared.made.map(ofInstall) },
    firstCalls: firstCallWaits(one, prepared),
  }
}

function pool(installs, now) {
  const from = Math.min(...installs.map(({ prepared }) => prepared.eventsFrom))
  const all = (name) => installs.flatMap(({ prepared }) => prepared[name])
  return {
    lines: installs.flatMap(({ lines }) => lines),
    prepared: { now, eventsFrom: from, screenFrom: from, kept: all('kept'), made: all('made'), waits: [], opens: all('opens') },
    firstCalls: installs.flatMap(({ firstCalls }) => firstCalls),
  }
}

function codesOf(calls) {
  const codes = {}
  for (const { result } of calls) codes[result] = (codes[result] ?? 0) + 1
  return Object.fromEntries(Object.entries(codes).sort(([, a], [, b]) => b - a))
}

function failuresByKind(failures) {
  const kinds = {}
  for (const { place, part, failure, cause, version } of failures) {
    const name = [place, part, failure, cause].filter((word) => word !== undefined).join(' ')
    kinds[name] ??= { count: 0, versions: [] }
    kinds[name].count += 1
    if (!kinds[name].versions.includes(version)) kinds[name].versions.push(version)
  }
  return Object.fromEntries(Object.entries(kinds).sort(([, a], [, b]) => b.count - a.count))
}

function failedLines(lines) {
  const failed = lines.filter(({ event }) => event === 'failed')
  return { ended: failed.filter(({ failure }) => failure === 'ended'), failures: failed.filter(({ failure }) => failure !== 'ended') }
}

function allNumbers({ lines, prepared, firstCalls }) {
  const calls = lines.filter(({ kind }) => kind === 'call')
  const failed = calls.filter(({ result }) => result !== 'ok')
  const timed = calls.filter(({ tool }) => !BUILD_TOOLS.has(tool))
  const starts = lines.filter(({ kind }) => kind === 'start')
  const { ended, failures } = failedLines(lines)
  const own = Object.entries(numbersOf(prepared, -Infinity, Infinity)).filter(([name]) => !FROM_CHATS.has(name))
  return {
    'fast.first_call': spread(firstCalls.map(({ wait }) => wait)),
    'fast.slow_calls': share(timed.filter(({ durationMs }) => durationMs > SLOW_MS).length, timed.length),
    'fast.start': spread(starts.flatMap(({ allShownMs }) => allShownMs === null ? [] : [allShownMs])),
    ...Object.fromEntries(own),
    'right.failed_calls': { ...share(failed.length, calls.length), codes: codesOf(failed) },
    'right.failures': { count: starts.length + failures.length + ended.length, value: failures.length, byWidget: failures.filter(({ widget }) => widget !== undefined).length, starts: starts.length, ended: ended.length, kinds: failuresByKind(failures) },
  }
}

const isUse = ({ kind, by }) => kind === 'call' || (kind === 'event' && by !== 'app')

function weeksOf(installs, now) {
  const weeks = lastWeeks(now, WEEKS).map(({ from, to }) => ({ from, to, inUse: new Set(installs.flatMap(({ lines }, at) => lines.some((line) => isUse(line) && line.at >= from && line.at < to) ? [at] : [])) }))
  return weeks.map(({ from, to, inUse }, at) => {
    const before = weeks[at - 1]?.inUse ?? new Set()
    return { from, to, inUse: inUse.size, before: before.size, back: [...before].filter((install) => inUse.has(install)).length }
  })
}

const inUseFrom = (installs, from, to) => installs.filter(({ lines }) => lines.some((line) => isUse(line) && line.at >= from && line.at < to)).map(({ install }) => install)

function startOfDay(now, back) {
  const day = new Date(now)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - back).getTime()
}

function peopleOf(installs, now) {
  const end = now + 1
  const days = Array.from({ length: DAYS }, (_, at) => startOfDay(now, DAYS - 1 - at)).map((from, at, all) => ({ from, inUse: inUseFrom(installs, from, all[at + 1] ?? end).length }))
  const week = new Set(inUseFrom(installs, startOfDay(now, 6), end))
  const before = inUseFrom(installs, startOfDay(now, 13), startOfDay(now, 6))
  return { total: installs.length, today: days.at(-1).inUse, week: week.size, before: before.length, back: before.filter((install) => week.has(install)).length, days }
}

function summaryOf({ install, lines }) {
  const uses = lines.filter(isUse)
  const calls = lines.filter(({ kind }) => kind === 'call')
  return {
    install,
    first: lines[0].at,
    last: lines.at(-1).at,
    lastUse: uses.at(-1)?.at ?? null,
    minutes: lines.filter(({ event, by }) => event === 'used' && by === 'user').length,
    version: lines.at(-1).version,
    daysInUse: new Set(uses.map(({ at }) => Math.floor(at / DAY_MS))).size,
    agents: [...new Set(lines.flatMap(({ agent }) => agent === undefined ? [] : [agent]))].sort(),
    widgets: new Set(uses.flatMap(({ widget }) => widget === undefined ? [] : [widget])).size,
    calls: calls.length,
    failedBuilds: calls.filter(({ tool, result }) => BUILD_TOOLS.has(tool) && result !== 'ok').length,
    failedCalls: calls.filter(({ result }) => result !== 'ok').length,
    failures: failedLines(lines).failures.length,
  }
}

function ownState({ own, found, kept }) {
  const isIn = (list) => list.some(({ install }) => install === own)
  if (own === undefined) return 'unknown'
  if (isIn(kept)) return 'counted'
  return isIn(found) ? 'left out' : 'sent nothing'
}

function oneInstall(found, start) {
  const matches = found.filter(({ install }) => install.startsWith(start))
  if (matches.length === 1) return matches
  throw new Error(matches.length === 0 ? `no install starts with ${start}` : `${String(matches.length)} installs start with ${start}, so give more of the ID`)
}

export function installsReport({ rows, own, only, withMe = false, now = Date.now(), builtIn }) {
  const found = linesByInstall(rows)
  const kept = only === undefined ? found.filter(({ install }) => withMe || install !== own) : oneInstall(found, only)
  const installs = kept.map((one) => prepareInstall(one, { now, builtIn }))
  const each = installs.map(allNumbers)
  const numbers = installs.length === 0 ? {} : allNumbers(pool(installs, now))
  return {
    madeAt: now,
    installs: installs.length,
    lines: installs.reduce((sum, { lines }) => sum + lines.length, 0),
    days: installs.length === 0 ? 0 : (now - Math.min(...installs.map(({ prepared }) => prepared.eventsFrom))) / DAY_MS,
    ...(only !== undefined && { only: kept[0].install }),
    people: peopleOf(kept, now),
    each: kept.map(summaryOf).sort((a, b) => b.last - a.last),
    ownInstall: ownState({ own, found, kept }),
    numbers: Object.fromEntries(Object.entries(numbers).map(([name, number]) => [name, { ...number, installs: each.filter((one) => one[name].count > 0).length }])),
    weeks: weeksOf(installs, now),
  }
}
