import { useEffect, useRef, useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import { useValues, type Values } from '@berberine/shell/slot'
import { Ink, type Stroke } from './ink.tsx'
import { SceneFoot, type Act } from './scene-foot.tsx'
import { createRenderer, threeLibrary, type ThreeRenderer } from './vendor/scene.js'

export interface SceneDrawing { name: string, text?: string, bare?: boolean, phase: 'partial' | 'stopped' | 'done' }
export interface SceneView { drawings: SceneDrawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }

const VARIABLE = /"(?:[^"\\]|\\.)*(?:"|$)|\$([A-Za-z_]\w*)/g

export function idlePorts(view: SceneView, ids: string[]): string[] {
  const text = view.drawings.find((one) => one.name === view.open)?.text ?? ''
  const read = new Set([...text.matchAll(VARIABLE)].map((one) => one[1]))
  return ids.filter((id) => !read.has(id))
}

const CONTROL = /"(?:[^"\\]|\\.)*(?:"|$)|\b(Slider|Toggle|Select|Input|Button)\(/g
const hasControls = (text: string): boolean => [...text.matchAll(CONTROL)].some((one) => one[1] !== undefined)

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

  const text = bindPorts(drawing.text ?? '', values)
  useEffect(() => { renderer.current?.update(text, drawing.phase === 'partial') }, [text, drawing.phase])

  useEffect(() => {
    if (seenRev === rev) return
    const timer = setTimeout(() => { void call('seen', { rev, errors: failure === '' ? errors.current : [failure], slot: 'scene' }) }, 60)
    return () => { clearTimeout(timer) }
  }, [rev, seenRev, call, failure])

  return failure === '' ? <div ref={box} className="scene-box" data-bare={drawing.bare === true ? '' : undefined} /> : <p role="alert" className="p-3 text-sm text-destructive-text">The 3D view did not start: {failure}</p>
}

export function SceneFrame({ view, inks, dropped, controls }: { view: SceneView, inks: Record<string, Stroke[]>, dropped: string | undefined, controls: boolean }) {
  const call = useCall()
  const [pen, setPen] = useState(false)
  const [pending, setPending] = useState<{ name: string, stroke: Stroke }[]>([])
  const [refusal, setRefusal] = useState('')
  const drawing = view.drawings.find((one) => one.name === view.open)
  const name = drawing?.name ?? ''
  const stored = inks[name] ?? []
  const saved = pending.filter((one) => one.name === name && stored.some((old) => old.id === one.stroke.id))
  if (saved.length > 0) setPending(pending.filter((one) => !saved.includes(one)))
  const strokes = [...stored, ...pending.filter((one) => one.name === name && !saved.includes(one)).map((one) => one.stroke)]
  const act: Act = async (action, args) => {
    const answer = await call(action, args)
    setRefusal(answer.ok ? '' : answer.message)
    return answer.ok
  }
  const add = async (stroke: Stroke) => {
    setPending((all) => [...all, { name, stroke }])
    if (!await act('ink', { name, stroke })) setPending((all) => all.filter((one) => one.stroke.id !== stroke.id))
  }
  const erase = (all: boolean) => {
    setPending([])
    void act('unink', { name, all })
  }
  return (
    <section className="relative flex min-h-0 flex-1 flex-col" aria-label={drawing?.name ?? '3D scene'}>
      <div data-scene-canvas />
      {drawing === undefined
        ? <p className="m-auto p-6 text-center text-sm text-muted-foreground">Ask your agent to draw something in 3D. It comes here.</p>
        : (
          <div className="relative flex min-h-0 flex-1 flex-col">
            <Live key={name} drawing={drawing} rev={view.rev} seenRev={view.seen.rev} />
            <Ink strokes={strokes} active={pen} onStroke={(stroke) => { void add(stroke) }} />
          </div>
        )}
      <SceneFoot names={view.drawings.map((one) => one.name)} drawing={drawing} dropped={dropped} controls={controls || hasControls(drawing?.text ?? '')}
        strokes={strokes.length} refusal={refusal} pen={pen} onPen={setPen} onErase={erase} act={act} />
    </section>
  )
}
