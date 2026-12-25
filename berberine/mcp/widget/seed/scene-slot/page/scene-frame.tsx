import { useEffect, useRef, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import { useValues, type Values } from '@berberine/shell/slot'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Ink, type Stroke } from './ink.tsx'
import { createRenderer, threeLibrary, type ThreeRenderer } from './vendor/scene.js'

export interface SceneDrawing { name: string, text: string, phase: 'partial' | 'stopped' | 'done' }
export interface SceneView { drawings: SceneDrawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

const VARIABLE = /"(?:[^"\\]|\\.)*(?:"|$)|\$([A-Za-z_]\w*)/g

export function idlePorts(view: SceneView, ids: string[]): string[] {
  const text = view.drawings.find((one) => one.name === view.open)?.text ?? ''
  const read = new Set([...text.matchAll(VARIABLE)].map((one) => one[1]))
  return ids.filter((id) => !read.has(id))
}

export const bindPorts = (text: string, values: Values): string => text.replace(VARIABLE, (whole, id?: string) => {
  const value = id === undefined ? undefined : values[id]
  return value === undefined ? whole : JSON.stringify(value)
})

function Live({ drawing, rev, seenRev }: { drawing: SceneDrawing, rev: number, seenRev: number }) {
  const call = useCall()
  const values = useValues()
  const box = useRef<HTMLDivElement>(null)
  const renderer = useRef<ThreeRenderer | null>(null)
  const errors = useRef<string[]>([])
  const [failure, setFailure] = useState('')

  useEffect(() => {
    if (box.current === null) return
    try {
      renderer.current = createRenderer(box.current, {
        library: threeLibrary,
        fontUrl: null,
        onError: (found) => { errors.current = found.filter((one) => one.severity !== 'warning').map((one) => one.message.slice(0, 400)).slice(0, 20) },
      })
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    }
    return () => { renderer.current?.dispose(); renderer.current = null }
  }, [])

  const text = bindPorts(drawing.text, values)
  useEffect(() => { renderer.current?.update(text, drawing.phase === 'partial') }, [text, drawing.phase])

  useEffect(() => {
    if (seenRev === rev) return
    const timer = setTimeout(() => { void call('seen', { rev, errors: failure === '' ? errors.current : [failure], slot: 'scene' }) }, 60)
    return () => { clearTimeout(timer) }
  }, [rev, seenRev, call, failure])

  return failure === '' ? <div ref={box} className="scene-box" /> : <p role="alert" className="p-3 text-sm text-destructive-text">The 3D view did not start: {failure}</p>
}

export function SceneFrame({ view, inks }: { view: SceneView, inks: Record<string, Stroke[]> }) {
  const call = useCall()
  const [pen, setPen] = useState(false)
  const [pending, setPending] = useState<{ name: string, stroke: Stroke }[]>([])
  const [refusal, setRefusal] = useState('')
  const drawing = view.drawings.find((one) => one.name === view.open)
  if (drawing === undefined) return <p className="m-auto p-6 text-center text-sm text-muted-foreground">Ask your agent to draw something in 3D. It comes here.</p>
  const stored = inks[drawing.name] ?? []
  const strokes = [...stored, ...pending.filter((one) => one.name === drawing.name && !stored.some((old) => old.id === one.stroke.id)).map((one) => one.stroke)]
  const add = async (stroke: Stroke) => {
    const { name } = drawing
    setPending((all) => [...all, { name, stroke }])
    const answer = await call('ink', { name, stroke })
    setRefusal(answer.ok ? '' : answer.message)
    if (!answer.ok) setPending((all) => all.filter((one) => one.stroke.id !== stroke.id))
  }
  const erase = async (all: boolean) => {
    setPending([])
    const answer = await call('unink', { name: drawing.name, all })
    setRefusal(answer.ok ? '' : answer.message)
  }
  return (
    <section className="relative flex min-h-0 flex-1 flex-col" aria-label={drawing.name}>
      <div data-scene-canvas />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <Live key={drawing.name} drawing={drawing} rev={view.rev} seenRev={view.seen.rev} />
        <Ink strokes={strokes} active={pen} onStroke={(stroke) => { void add(stroke) }} />
      </div>
      <div className="scene-foot">
        {view.drawings.length > 1 && view.drawings.map((one) => (
          <Button key={one.name} size="sm" variant={one.name === view.open ? 'outline' : 'ghost'} onClick={() => { void call('open', { name: one.name, slot: 'scene' }) }}>{one.name}</Button>
        ))}
        {drawing.phase === 'partial' && <Button size="sm" onClick={() => { void call('stop', {}) }}>Stop drawing</Button>}
        {drawing.phase === 'stopped' && <span className="text-xs text-muted-foreground" role="status">Stopped part way</span>}
        <span className="ml-auto flex items-center gap-1">
          {refusal !== '' && <span role="alert" className="text-xs text-destructive-text">{refusal}</span>}
          {strokes.length > 0 && <Button size="sm" variant="ghost" onClick={() => { void erase(false) }}>Undo</Button>}
          {strokes.length > 0 && <Button size="sm" variant="ghost" onClick={() => { void erase(true) }}>Clear</Button>}
          <Button size="sm" variant={pen ? 'default' : 'outline'} aria-pressed={pen} onClick={() => { setPen(!pen) }}>{pen ? 'Stop drawing on it' : 'Draw on it'}</Button>
        </span>
      </div>
    </section>
  )
}
