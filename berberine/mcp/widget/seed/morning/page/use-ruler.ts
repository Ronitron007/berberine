import type { KeyboardEvent } from 'react'
import type { DayData, Finished, Run } from './data.ts'
import type { Model } from './day-model.ts'
import { place, useDrag, type Held, type Over } from './drag.ts'

export type Places = [id: string, label: string][]

export function skyPlaces(held: Held, runningId: string | undefined): Places {
  if (held.kind === 'done') return [['reopen', 'Open it again']]
  if (held.kind !== 'idea') return []
  if (held.id === runningId) return [['done', 'Done'], ['pause', 'Pause']]
  const start: Places = runningId === undefined ? [['start', 'Start']] : []
  return [...start, ['done', 'Already done'], ['later', 'Tomorrow'], ['gone', 'Let it go']]
}

export function useRuler(data: DayData, { free, running }: Model, run: Run) {
  const act = (kind: string, id: string) => {
    if (kind === 'start') return run('start', { id })
    if (kind === 'done') return run('finish', { done: true, id })
    if (kind === 'pause') return run('finish', { done: false })
    return run('pass', { id, why: kind === 'gone' ? 'drop' : 'later' })
  }
  const move = (action: string, ids: string[], id: string, target: string, after: boolean) => {
    const next = place(ids, id, target, after)
    if (next.join() !== ids.join()) void run(action, { ids: next })
  }
  const dropDone = (at: string, where: string, target: string, after: boolean) => {
    const was = [...data.done, ...data.days.flatMap((day) => day.done)].find((one) => String(one.at) === at)
    if (was === undefined) return
    if (where === 'sky') void run('reopen', { at: was.at })
    if (where !== 'idea') return
    const ids = target === running?.id ? [was.id, ...free] : place(free.filter((id) => id !== was.id), was.id, target, after)
    void run('reopen', { at: was.at, ids })
  }
  const drop = (thing: Held, to: Over) => {
    if (to === null) return
    const cut = to.drop.indexOf(':')
    const where = to.drop.slice(0, cut)
    const target = to.drop.slice(cut + 1)
    if (thing.kind === 'done') dropDone(thing.id, where, target, to.after)
    else if (thing.kind === 'note') { if (where === 'idea') void run('attach', { at: Number(thing.id), about: target }) }
    else if (where === 'sky') void act(target, thing.id)
    else if (where !== thing.kind) return
    else if (thing.kind === 'area') move('rank', data.core.areas.map((area) => area.id), thing.id, target, to.after)
    else if (thing.id !== running?.id && target !== running?.id) move('arrange', free, thing.id, target, to.after)
  }
  const drag = useDrag(drop)

  const keysOf = (id: string) => (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey) return
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key] ?? 0
    const at = free.indexOf(id)
    const target = step === 0 || at < 0 ? undefined : free[at + step]
    if (target !== undefined) {
      event.preventDefault()
      move('arrange', free, id, target, step > 0)
    } else if (event.key === 'Enter' && (running === null || running.id === id)) void act(running === null ? 'start' : 'done', id)
    else if (event.key === 't' && id !== running?.id) void act('later', id)
  }
  const carryDone = (done: Finished) => ({
    ...drag.grab({ kind: 'done', id: String(done.at), label: done.title }),
    'tabIndex': 0,
    'aria-label': `${done.title}, done. Enter: open it again.`,
    'onKeyDown': (event: KeyboardEvent) => { if (event.key === 'Enter' && event.target === event.currentTarget) void run('reopen', { at: done.at }) },
  })
  return { ...drag, keysOf, carryDone }
}
export type RulerHands = ReturnType<typeof useRuler>
