import type { Booked, DayData, Idea } from './data.ts'
import { clock, HOUR, midnight, MINUTE } from './time.ts'

const GAP = 10 * MINUTE
const STEP = 5 * MINUTE
const MORNING_HOURS = 8
const LATEST_RISE_HOURS = 16
const RECAP_BEFORE = HOUR

export interface Row { start: number, when: string, title: string, idea: Idea | null }

function firstFree(from: number, minutes: number, booked: Booked[]): number {
  let at = Math.ceil((from + GAP) / STEP) * STEP
  for (const { from: starts, to: ends } of booked) {
    if (starts !== undefined && ends !== undefined && at < ends && at + minutes * MINUTE > starts) at = ends + GAP
  }
  return at
}

function layRows(ideas: Idea[], from: number, sunset: number, booked: Booked[]): Row[] {
  const sorted = [...booked].sort((a, b) => (a.from ?? 0) - (b.from ?? 0))
  const rows = booked.map((one): Row => ({ start: one.from ?? 0, when: one.time, title: one.title, idea: null }))
  let at = from
  for (const [index, idea] of ideas.entries()) {
    const { after = 0 } = idea
    const waits = ideas.slice(index + 1).every((next) => (next.after ?? 0) >= after)
    const start = firstFree(waits ? Math.max(at, after - GAP) : at, idea.minutes, sorted)
    at = start + idea.minutes * MINUTE
    rows.push({ start, when: start >= sunset ? 'Tomorrow' : clock(start), title: idea.title, idea })
  }
  return rows.sort((a, b) => a.start - b.start)
}

export interface Pulled { id: string, minutes: number }

export function modelOf(data: DayData, now: number, pulled: Pulled | null) {
  const ideas = data.order.map((idea) => (idea.id === pulled?.id ? { ...idea, minutes: pulled.minutes } : idea))
  const [top, ...rest] = ideas
  const started = top !== undefined && data.core.running?.id === top.id ? data.core.running : null
  const running = data.lapses !== null && now >= data.lapses ? null : started
  const planned = (top?.minutes ?? 0) * MINUTE
  const ends = running === null ? now + planned : Math.max(now, running.at + planned)
  const start = midnight(data.today)
  const set = start + data.values.night * HOUR
  const rise = data.here !== null && data.here < start + LATEST_RISE_HOURS * HOUR ? data.here : start + MORNING_HOURS * HOUR
  const booked = data.agenda.filter((one) => one.to === undefined || one.to > now)
  return {
    top,
    started,
    running,
    spent: running === null ? 0 : Math.max(0, (now - running.at) / MINUTE),
    ends,
    rise,
    set,
    rows: layRows(rest, ends, set, booked),
    isEvening: now >= set - RECAP_BEFORE,
    isOld: data.planDay !== data.today && ideas.length > 0,
    free: (running === null ? ideas : rest).map((idea) => idea.id),
    isNew: ideas.length + data.agenda.length + data.done.length + data.days.length === 0,
  }
}
export type Model = ReturnType<typeof modelOf>
