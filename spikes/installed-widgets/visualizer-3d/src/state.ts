/**
 * The state of the widget and the pure operations on it. The network lives in index.ts. This file only decides what
 * the state becomes, so the tests can drive it without Claude.
 *
 * The bridge token is not here. It lives in src/bridgetoken.ts, because an agent can read the whole state of a widget.
 */
import type { Scene } from './scene'

export type Mode = 'new' | 'refine'

export interface Job {
  id: number
  status: 'idle' | 'working' | 'error'
  prompt: string
  mode: Mode
  started: number
  error: string
  model: string
  /** true: build in passes, plan then groups. Only a new scene builds in passes. */
  detail?: boolean
  /** what the job does now, such as "Building groups: 3 of 6", or '' */
  stage?: string
}

export interface Entry {
  id: number
  prompt: string
  mode: Mode | 'agent'
  at: number
  model: string
  secs: number
  usd: number | null
  scene: Scene
}

/** The answer of the page to a check. debug: window.VERIFY is false, so a failed scene shows anyway. */
export interface Verdict { ok: boolean; error: string; debug: boolean }
/** A message over the stage: a scene that verify refused, or a scene that shows with failed checks in debug mode. */
export interface Notice { kind: 'refused' | 'warned'; text: string }

export interface State {
  /** the message over the stage, until the next scene shows or the user closes it */
  notice?: Notice | null
  /** the Claude model the user picked, by CLI alias; '' means the default */
  model: string
  job: Job
  /** the id of the entry on screen */
  current: number | null
  history: Entry[]
  nextId: number
  chip: string
  /** false: the Quick build, one request. Missing or true: the Detailed build. */
  detail?: boolean
}

export const HISTORY = 15
export const MAX_PROMPT = 3000

export function initialState(): State {
  return {
    model: '',
    job: { id: 0, status: 'idle', prompt: '', mode: 'new', started: 0, error: '', model: '' },
    current: null,
    history: [],
    nextId: 1,
    chip: 'Ready',
    notice: null,
  }
}

export const shown = (s: State): Entry | null => s.history.find((e) => e.id === s.current) ?? null

function chip(s: State): State {
  const e = shown(s)
  const c = s.job.status === 'working' ? 'Building' : s.job.status === 'error' ? 'Error' : e ? e.scene.title.slice(0, 40) : 'Ready'
  return c === s.chip ? s : { ...s, chip: c }
}

/** A job to start: the reducer opens it, the caller sends the request. */
export interface Start { job: Job; current: Scene | null }

/**
 * One operation of the page.
 *   gen:<prompt>     build a new scene
 *   refine:<prompt>  change the scene on screen
 *   cancel           stop the request
 *   model:<id>       pick a model; model: with no id goes back to the default
 *   detail:on|off    the Detailed build (plan, then groups) or the Quick build (one request)
 *   show:<id>        show a scene of the history
 *   del:<id>         remove a scene from the history
 *   dismiss          close the error and the notice
 * A prompt or an id can hold a colon, so the value is everything after the first colon.
 */
export function reduce(s: State, op: string, now: number, hasKey: boolean): { state: State; start: Start | null } {
  const i = op.indexOf(':')
  const name = i < 0 ? op : op.slice(0, i)
  const arg = i < 0 ? '' : op.slice(i + 1)
  const keep = { state: s, start: null }
  switch (name) {
    case 'gen':
    case 'refine': {
      const prompt = arg.trim().slice(0, MAX_PROMPT)
      if (prompt === '' || s.job.status === 'working') return keep
      if (!hasKey) {
        return { state: chip({ ...s, job: { ...s.job, status: 'error', error: 'Claude Bridge has no token. Run claude-bridge/install.sh, then reload the widget.' } }), start: null }
      }
      const on = shown(s)
      const mode: Mode = name === 'refine' && on ? 'refine' : 'new'
      const job: Job = { id: s.job.id + 1, status: 'working', prompt, mode, started: now, error: '', model: s.model, detail: mode === 'new' && s.detail !== false, stage: '' }
      return { state: chip({ ...s, job }), start: { job, current: mode === 'refine' && on ? on.scene : null } }
    }
    case 'cancel':
      return s.job.status === 'working' ? { state: chip({ ...s, job: { ...s.job, status: 'idle' } }), start: null } : keep
    case 'dismiss': {
      if (s.job.status !== 'error' && !s.notice) return keep
      const job = s.job.status === 'error' ? { ...s.job, status: 'idle' as const, error: '' } : s.job
      return { state: chip({ ...s, job, notice: null }), start: null }
    }
    case 'detail':
      return { state: { ...s, detail: arg !== 'off' }, start: null }
    case 'model':
      return { state: { ...s, model: arg.trim().slice(0, 120) }, start: null }
    case 'show': {
      const id = Number(arg)
      return s.history.some((e) => e.id === id) ? { state: chip({ ...s, current: id, notice: null }), start: null } : keep
    }
    case 'del': {
      const id = Number(arg)
      if (!s.history.some((e) => e.id === id)) return keep
      const history = s.history.filter((e) => e.id !== id)
      const current = s.current === id ? (history[0]?.id ?? null) : s.current
      return { state: chip({ ...s, history, current }), start: null }
    }
    default:
      return keep
  }
}

/** Put a finished scene on screen and at the top of the history. A result of a cancelled or older job is dropped. */
export function finish(s: State, jobId: number, scene: Scene, now: number, model: string, usd: number | null): State {
  if (s.job.id !== jobId || s.job.status !== 'working') return s
  const entry: Entry = { id: s.nextId, prompt: s.job.prompt, mode: s.job.mode, at: now, model, secs: Math.round((now - s.job.started) / 1000), usd, scene }
  return chip({
    ...s,
    job: { ...s.job, status: 'idle', model },
    history: [entry, ...s.history].slice(0, HISTORY),
    current: entry.id,
    nextId: s.nextId + 1,
    notice: null,
  })
}

/** Say what a running job does now. A cancelled or older job changes nothing. */
export function progress(s: State, jobId: number, stage: string): State {
  return s.job.id === jobId && s.job.status === 'working' ? { ...s, job: { ...s.job, stage } } : s
}

/** Show why a job failed. A failure of a cancelled or older job is dropped. */
export function fail(s: State, jobId: number, error: string): State {
  if (s.job.id !== jobId || s.job.status !== 'working') return s
  return chip({ ...s, job: { ...s.job, status: 'error', error } })
}

/** A scene that an agent sends. It goes on screen like a generated one. A notice stays with it, else the old notice goes. */
export function put(s: State, scene: Scene, prompt: string, now: number, notice: Notice | null = null): State {
  const entry: Entry = { id: s.nextId, prompt: prompt || scene.title, mode: 'agent', at: now, model: 'agent', secs: 0, usd: null, scene }
  return chip({ ...s, history: [entry, ...s.history].slice(0, HISTORY), current: entry.id, nextId: s.nextId + 1, notice })
}

/** Refuse a scene: the scene on screen stays, and the notice tells why the new scene did not show. */
export const refuse = (s: State, text: string): State => ({ ...s, notice: { kind: 'refused', text } })

/** After a restart no request is running, so a job that says it is working is stale. */
export function recover(s: State): State {
  return s.job.status === 'working' ? chip({ ...s, job: { ...s.job, status: 'error', error: 'The widget restarted during the request. Try again.' } }) : s
}
