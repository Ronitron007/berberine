import { useEffect, useRef, useState, type PointerEvent } from 'react'

export interface Stroke { id: string, points: number[] }

const TAP = 6

const pairs = (points: number[]): string => {
  const out: string[] = []
  for (let i = 0; i + 1 < points.length; i += 2) out.push(`${String(points[i])},${String(points[i + 1])}`)
  return out.join(' ')
}

function pressUnder(layer: SVGSVGElement, x: number, y: number): boolean {
  const button = document.elementsFromPoint(x, y).find((one) => !layer.contains(one) && one.closest('button') !== null)?.closest('button')
  button?.click()
  return button != null
}

export function Ink({ strokes, active, onStroke }: { strokes: Stroke[], active: boolean, onStroke: (stroke: Stroke) => void }) {
  const layer = useRef<SVGSVGElement>(null)
  const [ratio, setRatio] = useState(1)
  const [now, setNow] = useState<number[]>([])
  const live = useRef<number[] | null>(null)

  useEffect(() => {
    const target = layer.current
    if (target === null) return
    const watch = new ResizeObserver(() => {
      const { width, height } = target.getBoundingClientRect()
      if (height > 0) setRatio(width / height)
    })
    watch.observe(target)
    return () => { watch.disconnect() }
  }, [])

  const add = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (live.current === null || live.current.length >= 4000) return
    live.current = [...live.current, Math.round((event.clientX - box.left - box.width / 2) / box.height * 1000), Math.round((event.clientY - box.top) / box.height * 1000)]
    setNow(live.current)
  }
  const end = (event: PointerEvent<SVGSVGElement>) => {
    const points = live.current
    live.current = null
    setNow([])
    if (points === null || points.length < 2) return
    const [x0 = 0, y0 = 0] = points
    const moved = points.some((value, i) => Math.abs(value - (i % 2 === 0 ? x0 : y0)) > TAP)
    if (!moved && pressUnder(event.currentTarget, event.clientX, event.clientY)) return
    onStroke({ id: crypto.randomUUID(), points: points.length === 2 ? [x0, y0, x0, y0] : points })
  }

  return (
    <svg
      ref={layer} className="ink-layer" data-active={active} aria-label="Your drawing on top of the 3D scene" role="img"
      viewBox={`${String(-500 * ratio)} 0 ${String(1000 * ratio)} 1000`} preserveAspectRatio="none"
      onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); live.current = []; add(event) }}
      onPointerMove={add} onPointerUp={end} onPointerCancel={() => { live.current = null; setNow([]) }}
    >
      {strokes.map((one) => <polyline key={one.id} points={pairs(one.points)} />)}
      {now.length > 0 && <polyline points={pairs(now)} />}
    </svg>
  )
}
