import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useLatest } from './use-latest.ts'

export interface Held { kind: 'idea' | 'note' | 'area' | 'done', id: string, label: string }
export type Over = { drop: string, after: boolean } | null
export interface Grip { onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void }
export type Grab = (thing: Held) => Grip

const START_PX = 5
const NO_GRIP = 'input,textarea,button,[data-edge]'

function dropUnder(x: number, y: number): Over {
  for (const element of document.elementsFromPoint(x, y)) {
    const hit = element.closest<HTMLElement>('[data-drop]')
    if (hit?.dataset.drop === undefined) continue
    const box = hit.getBoundingClientRect()
    return { drop: hit.dataset.drop, after: y > box.top + box.height / 2 }
  }
  return null
}

function swallowClick(): void {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
  }
  window.addEventListener('click', swallow, { capture: true, once: true })
  requestAnimationFrame(() => { window.removeEventListener('click', swallow, { capture: true }) })
}

export function useDrag(onDrop: (held: Held, over: Over) => void) {
  const [held, setHeld] = useState<Held | null>(null)
  const [over, setOver] = useState<Over>(null)
  const [point, setPoint] = useState({ x: 0, y: 0 })
  const latest = useLatest(onDrop)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => { stop.current?.() }, [])

  const begin = (thing: Held, from: { x: number, y: number }) => {
    const watch = new AbortController()
    let carrying = false
    const end = () => {
      watch.abort()
      stop.current = null
      setHeld(null)
      setOver(null)
    }
    const move = (event: PointerEvent) => {
      if (!carrying && Math.hypot(event.clientX - from.x, event.clientY - from.y) < START_PX) return
      if (!carrying) setHeld(thing)
      carrying = true
      setPoint({ x: event.clientX, y: event.clientY })
      setOver(dropUnder(event.clientX, event.clientY))
    }
    const up = (event: PointerEvent) => {
      const target = carrying ? dropUnder(event.clientX, event.clientY) : null
      end()
      if (!carrying) return
      swallowClick()
      latest.current(thing, target)
    }
    stop.current?.()
    stop.current = end
    const { signal } = watch
    window.addEventListener('pointermove', move, { signal })
    window.addEventListener('pointerup', up, { signal })
    window.addEventListener('pointercancel', end, { signal })
    window.addEventListener('keydown', (event) => { if (event.key === 'Escape') end() }, { signal })
  }

  const grab: Grab = (thing) => ({
    onPointerDown: (event) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest(NO_GRIP) !== null) return
      begin(thing, { x: event.clientX, y: event.clientY })
    },
  })
  return { held, over, point, grab }
}

export function place(ids: string[], moved: string, target: string, after: boolean): string[] {
  if (moved === target) return ids
  const rest = ids.filter((id) => id !== moved)
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, moved)
  return rest
}
