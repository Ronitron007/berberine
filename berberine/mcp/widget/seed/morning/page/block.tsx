import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { Idea, Run } from './data.ts'
import type { Pulled } from './day-model.ts'
import type { Grip, Over } from './drag.ts'
import { length } from './time.ts'

export const PX_PER_MINUTE = 1.5

export interface BlockProps {
  idea: Idea
  children: ReactNode
  className: string
  style: CSSProperties
  grip: Grip
  over: Over
  run: Run
  isRunning: boolean
  onStretch: (pulled: Pulled | null) => void
  onKeyDown: (event: KeyboardEvent) => void
  onClick?: () => void
}

export function Block({ idea, children, className, style, grip, over, run, isRunning, onStretch, onKeyDown, onClick }: BlockProps) {
  const pull = (event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation()
    const edge = event.currentTarget
    const from = event.clientY
    const zoom = (edge as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1
    const watch = new AbortController()
    let { minutes } = idea
    const move = (now: PointerEvent) => {
      const wanted = idea.minutes + (now.clientY - from) / zoom / PX_PER_MINUTE
      minutes = Math.max(5, Math.min(480, Math.round(wanted / 5) * 5))
      onStretch({ id: idea.id, minutes })
    }
    const end = () => {
      watch.abort()
      if (minutes === idea.minutes) onStretch(null)
      else void run('stretch', { id: idea.id, minutes }).then(() => { onStretch(null) })
    }
    edge.setPointerCapture(event.pointerId)
    edge.addEventListener('pointermove', move, { signal: watch.signal })
    edge.addEventListener('pointerup', end, { signal: watch.signal })
    edge.addEventListener('pointercancel', end, { signal: watch.signal })
  }
  const drop = `idea:${idea.id}`
  const side = over?.after === true ? ' after' : ' before'
  return (
    <div
      {...grip} className={over?.drop === drop ? className + side : className} style={style} data-drop={drop} tabIndex={0} role="group" onKeyDown={onKeyDown} onClick={onClick}
      aria-label={`${idea.title}, ${length(idea.minutes)}. Enter: ${isRunning ? 'done' : 'start'}. Arrow keys: move. T: tomorrow.`}
    >
      {children}
      <span className="edge" data-edge onPointerDown={pull} onClick={(event) => { event.stopPropagation() }} />
    </div>
  )
}
