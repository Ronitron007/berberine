/**
 * The frame of the slot `scene`: the open drawing, live, in one renderer of threejs-lang. The renderer stays for as long as
 * the drawing is open, so a new rev and a port change the scene in place. It sends `seen` for each rev, as `SlotFrame` does.
 */
import { useEffect, useRef, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import { useValues, type Values } from '@berberine/shell/slot'
import { Button } from '@berberine/shell/ui/button.tsx'
import { createRenderer, threeLibrary, type ThreeRenderer } from './vendor/scene.js'

export interface SceneDrawing { name: string, text: string, phase: 'partial' | 'stopped' | 'done' }
export interface SceneView { drawings: SceneDrawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

/** Put the value of each port in place of its variable. A text in quotes stays as it is. */
export const bindPorts = (text: string, values: Values): string => text.replace(/"(?:[^"\\]|\\.)*(?:"|$)|\$([A-Za-z_]\w*)/g, (whole, id?: string) => {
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

export function SceneFrame({ view }: { view: SceneView }) {
  const call = useCall()
  const drawing = view.drawings.find((one) => one.name === view.open)
  if (drawing === undefined) return <p className="m-auto p-6 text-center text-sm text-muted-foreground">Ask the agent to draw something in 3D. It comes here.</p>
  return (
    <section className="relative flex min-h-0 flex-1 flex-col" aria-label={drawing.name}>
      <div data-scene-canvas />
      <Live key={drawing.name} drawing={drawing} rev={view.rev} seenRev={view.seen.rev} />
      <div className="scene-foot">
        {view.drawings.length > 1 && view.drawings.map((one) => (
          <Button key={one.name} size="sm" variant={one.name === view.open ? 'outline' : 'ghost'} onClick={() => { void call('open', { name: one.name, slot: 'scene' }) }}>{one.name}</Button>
        ))}
        {drawing.phase === 'partial' && <Button size="sm" onClick={() => { void call('stop', {}) }}>Stop drawing</Button>}
        {drawing.phase === 'stopped' && <span className="text-xs text-muted-foreground" role="status">Stopped part way</span>}
      </div>
    </section>
  )
}
