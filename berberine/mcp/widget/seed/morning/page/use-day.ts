import { useEffect, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import type { DayData, Run } from './data.ts'
import { useLatest } from './use-latest.ts'

const TICK_MS = 15_000
const SAID_MS = 30_000
const TRAVEL_PX = 20

export function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, TICK_MS)
    return () => { clearInterval(timer) }
  }, [])
  return { now, refresh: () => { setNow(Date.now()) } }
}

function useArrival(isAway: boolean, onArrive: () => void): void {
  const latest = useLatest(onArrive)
  useEffect(() => {
    if (!isAway) return
    const watch = new AbortController()
    const arrive = () => {
      watch.abort()
      latest.current()
    }
    let from: { x: number, y: number } | null = null
    const moved = ({ screenX: x, screenY: y }: PointerEvent) => {
      from ??= { x, y }
      if (Math.hypot(x - from.x, y - from.y) > TRAVEL_PX) arrive()
    }
    window.addEventListener('pointermove', moved, { signal: watch.signal })
    window.addEventListener('keydown', arrive, { signal: watch.signal })
    return () => { watch.abort() }
  }, [isAway, latest])
}

function useUndoKey(undo: () => void): void {
  const latest = useLatest(undo)
  useEffect(() => {
    const back = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== 'z' || (event.target as HTMLElement).closest('input,textarea') !== null) return
      event.preventDefault()
      latest.current()
    }
    window.addEventListener('keydown', back)
    return () => { window.removeEventListener('keydown', back) }
  }, [latest])
}

export function useOpenedCard() {
  const [opened, open] = useState('')
  useEffect(() => {
    if (opened === '') return
    const close = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest('.opened') === null) open((now) => (now === opened ? '' : now))
    }
    window.addEventListener('click', close, true)
    return () => { window.removeEventListener('click', close, true) }
  }, [opened])
  return { opened, open }
}

export function useMoves(data: DayData, now: number, refresh: () => void) {
  const call = useCall()
  const [error, setError] = useState('')
  const [movedAt, setMovedAt] = useState(0)
  const run: Run = async (action, args = {}) => {
    const reply = await call(action, args)
    setError(reply.ok ? '' : reply.message)
    if (reply.ok) setMovedAt(Date.now())
    refresh()
    return reply.ok
  }
  useArrival(data.here === null, () => { void call('here', {}).then(refresh) })
  useUndoKey(() => { void run('undo') })
  const isFresh = now - movedAt < SAID_MS && data.said !== ''
  const said = isFresh ? `${data.said}${data.canUndo ? ' ⌘Z takes it back.' : ''}` : ''
  return { run, error, said }
}
