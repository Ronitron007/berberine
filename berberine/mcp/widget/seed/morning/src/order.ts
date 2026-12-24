const LEAN = 0.25
const MINUTE = 60_000

export interface Idea { id: string, area?: string, title: string, step: string, minutes: number, byHand?: boolean, words?: boolean }
export interface Area { id: string, label: string, score: number }
export type LogKind = 'first' | 'later' | 'drop' | 'stop' | 'done' | 'own'
export interface LogEntry {
  at: number
  day: string
  kind: LogKind
  id: string
  title: string
  area?: string
  minutes?: number
  planned?: number
  over?: string
  was?: Idea
  reopened?: boolean
}
export interface Guess { day: string, id: string, title: string, because: string, right?: boolean, instead?: string }
export interface Core {
  guess: Guess | null
  guesses: Guess[]
  lessons: string[]
  wrong: string[]
  ideas: Idea[]
  areas: Area[]
  hidden: { day: string, ids: string[] }
  arranged: { day: string, ids: string[] }
  running: { id: string, at: number } | null
  pace: Record<string, number[]>
  log: LogEntry[]
}

export const empty = (): Core => ({
  guess: null,
  guesses: [],
  lessons: [],
  wrong: [],
  ideas: [],
  areas: [],
  hidden: { day: '', ids: [] },
  arranged: { day: '', ids: [] },
  running: null,
  pace: {},
  log: [],
})

export const labelOf = (core: Core, area?: string) => core.areas.find((one) => one.id === area)?.label ?? ''

function fit(idea: Idea, energy: number): number {
  const minutes = Math.min(idea.minutes, 60)
  return (energy < 3 ? (3 - energy) * (60 - minutes) : (energy - 3) * minutes) / 6
}

export function order(core: Core, day: string, energy = 3): Idea[] {
  const hidden = new Set(core.hidden.day === day ? core.hidden.ids : [])
  const byHand = core.arranged.day === day ? core.arranged.ids : []
  const turns = new Map<string, number>()
  const touch = (area = '') => turns.set(area, (turns.get(area) ?? 0) + 1)
  for (const entry of core.log) if (entry.day === day && entry.kind === 'done') touch(entry.area)

  const value = (idea: Idea): number => {
    if (idea.id === core.running?.id) return 2000
    const place = byHand.indexOf(idea.id)
    if (place >= 0) return 1000 - place
    const isGuess = core.guess?.day === day && core.guess.id === idea.id
    if (isGuess && !(energy < 3 && idea.minutes > 30)) return 500
    const score = core.areas.find((area) => area.id === idea.area)?.score ?? 0
    return score - 6 * (turns.get(idea.area ?? '') ?? 0) + fit(idea, energy)
  }

  let left = core.ideas.filter((idea) => !hidden.has(idea.id) || idea.id === core.running?.id)
  const sorted: Idea[] = []
  while (left.length > 0) {
    const next = left.reduce((best, idea) => (value(idea) > value(best) ? idea : best))
    left = left.filter((idea) => idea !== next)
    touch(next.area)
    sorted.push(next)
  }
  return sorted
}

export function lean(core: Core, up?: string, down?: string): { core: Core, said: string } {
  const label = labelOf(core, up) || labelOf(core, down)
  if (up === down || label === '') return { core, said: '' }
  const step = (id: string) => (id === up ? LEAN : 0) - (id === down ? LEAN : 0)
  const areas = core.areas.map((area) => ({ ...area, score: area.score + step(area.id) })).sort((a, b) => b.score - a.score)
  return { core: { ...core, areas }, said: ` “${label}” counts a little ${labelOf(core, up) === '' ? 'less' : 'more'} from now on.` }
}

export function keepPace(core: Core, idea: Idea, took: number): Core {
  const ratio = took / idea.minutes
  if (idea.area === undefined || ratio > 5) return core
  return { ...core, pace: { ...core.pace, [idea.area]: [...(core.pace[idea.area] ?? []), ratio].slice(-7) } }
}

export function estimate(core: Core, idea: Idea): number {
  const runs = [...(core.pace[idea.area ?? ''] ?? [])].sort((a, b) => a - b)
  const middle = runs[Math.floor(runs.length / 2)]
  if (idea.byHand === true || runs.length < 3 || middle === undefined) return idea.minutes
  return Math.max(5, Math.round(idea.minutes * middle / 5) * 5)
}

export function lapse(core: Core): number | undefined {
  const { running } = core
  const card = core.ideas.find((idea) => idea.id === running?.id)
  return running === null || card === undefined ? undefined : running.at + (2 * estimate(core, card) + 30) * MINUTE
}

export function settleGuess(core: Core, day: string, right: boolean, instead?: string): Core {
  const { guess } = core
  if (guess === null || guess.day !== day || guess.right !== undefined) return core
  const settled = { ...guess, right, ...(instead === undefined ? {} : { instead }) }
  return { ...core, guess: settled, guesses: [...core.guesses, settled].slice(-60) }
}
