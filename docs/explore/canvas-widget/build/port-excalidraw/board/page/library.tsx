/**
 * The board component: the Excalidraw editor in the whole window.
 * Agent changes reach the page as a new agentRev in the state. The page reconciles the stored elements with its live
 * scene (Excalidraw reconcileElements), converts the pending simple input (convertToExcalidrawElements), and writes the
 * result back with `sync`. User edits go back with `sync` too, debounced 400 ms.
 */
import './fonts.ts'
import '@excalidraw/excalidraw/index.css'
import { defineComponent } from '@openuidev/react-lang'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { CaptureUpdateAction, Excalidraw, convertToExcalidrawElements, getSceneVersion, reconcileElements, restoreElements } from '@excalidraw/excalidraw'
import { widgetLibrary } from '@deepwidgets/shell/library'
import { ToolsContext, type CallTool } from './tools.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
type El = { id: string, type: string, version?: number, isDeleted?: boolean, [k: string]: any }
interface FileRec { id: string, mimeType: string, dataURL: string, created: number }
interface Scene { elements: El[], files: Record<string, FileRec>, pending: { rev: number, item: El }[], agentRev: number, ack: number }

/** Diagnostics for the spike, read over the debug port. */
const diag = { applied: 0, syncs: 0, converted: 0, stubs: 0, errors: [] as string[], lastApplyMs: 0 }
;(window as any).__board = diag

const BINDABLE = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'image', 'frame'])

function BoardView({ scene, call }: { scene: Scene, call: CallTool | null }) {
  const api = useRef<any>(null)
  const [ready, setReady] = useState(false)
  const seen = useRef(-1)
  const known = useRef<Set<string>>(new Set())
  const lastVersion = useRef(-1)
  const sentFiles = useRef<Set<string>>(new Set())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const send = useCallback(() => {
    const a = api.current
    if (a === null || call === null || seen.current < 0) return
    const elements = a.getSceneElementsIncludingDeleted() as El[]
    const files = a.getFiles() as Record<string, FileRec>
    const fresh = Object.fromEntries(Object.entries(files).filter(([id]) => !sentFiles.current.has(id)).map(([id, f]) => [id, { id: f.id, mimeType: f.mimeType, dataURL: f.dataURL, created: f.created }]))
    for (const id of Object.keys(fresh)) sentFiles.current.add(id)
    known.current = new Set(elements.map((e) => e.id))
    lastVersion.current = getSceneVersion(elements as any)
    diag.syncs++
    call({ name: 'sync', arguments: { elements: JSON.parse(JSON.stringify(elements)), files: fresh, ack: seen.current } }).catch((error: unknown) => { diag.errors.push(`sync: ${String(error)}`) })
  }, [call])

  // Apply an agent change: reconcile, convert the pending input, write back.
  useEffect(() => {
    const a = api.current
    if (!ready || a === null || scene.agentRev === seen.current) return
    const t0 = performance.now()
    try {
      const hostIds = new Set(scene.elements.map((e) => e.id))
      const local = a.getSceneElementsIncludingDeleted() as El[]
      // Keep a local element that the host has, or one that the host never saw (drawn since the last sync).
      const keep = local.filter((e) => hostIds.has(e.id) || !known.current.has(e.id))
      const unsynced = keep.some((e) => !hostIds.has(e.id))
      const remote = restoreElements(scene.elements as any, null, { refreshDimensions: true, repairBindings: true })
      let merged = reconcileElements(keep as any, remote as any, a.getAppState()) as unknown as El[]
      const pend = scene.pending.filter((p) => p.rev > seen.current)
      const full = pend.filter((p) => typeof p.item.version === 'number').map((p) => p.item)
      const skel = pend.filter((p) => typeof p.item.version !== 'number').map((p) => ({ ...p.item }))
      // An arrow may bind to an element of an earlier add: convert a stub copy with the batch, then merge its bindings.
      const batch = new Set(skel.map((s) => s.id))
      const stubs: El[] = []
      for (const s of skel) for (const end of [s.start, s.end] as ({ id?: string } | undefined)[]) {
        const id = end?.id
        if (id === undefined || batch.has(id)) continue
        const ex = merged.find((e) => e.id === id && e.isDeleted !== true)
        if (ex === undefined || !BINDABLE.has(ex.type)) continue
        stubs.push({ type: ex.type, id, x: ex.x, y: ex.y, width: ex.width, height: ex.height, angle: ex.angle, ...(ex.type === 'text' ? { text: ex.text } : {}) })
        batch.add(id)
      }
      // convertToExcalidrawElements binds an arrow to elements by id but keeps the arrow where the input put it.
      // Place an arrow with from and to and no points between the two boxes, clipped to their edges.
      const box = (id: string) => skel.find((s) => s.id === id) ?? merged.find((e) => e.id === id && e.isDeleted !== true)
      for (const s of skel) {
        if ((s.type !== 'arrow' && s.type !== 'line') || s.points !== undefined) continue
        const a = s.start?.id === undefined ? undefined : box(s.start.id as string)
        const b = s.end?.id === undefined ? undefined : box(s.end.id as string)
        if (a === undefined || b === undefined) continue
        const center = (e: El) => [e.x + (e.width ?? 0) / 2, e.y + (e.height ?? 0) / 2] as const
        const [ax, ay] = center(a), [bx, by] = center(b)
        const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1
        const edge = (e: El, sign: number) => {
          const t = Math.min((e.width ?? 0) / 2 / (Math.abs(dx) || 1e-9), (e.height ?? 0) / 2 / (Math.abs(dy) || 1e-9))
          const [cx, cy] = center(e)
          return [cx + sign * (dx * t + dx / len * 8), cy + sign * (dy * t + dy / len * 8)] as const
        }
        const [sx, sy] = edge(a, 1), [ex, ey] = edge(b, -1)
        Object.assign(s, { x: sx, y: sy, points: [[0, 0], [ex - sx, ey - sy]], width: Math.abs(ex - sx), height: Math.abs(ey - sy) })
      }
      const converted = skel.length === 0 ? [] : convertToExcalidrawElements([...stubs, ...skel] as any, { regenerateIds: false }) as unknown as El[]
      const stubIds = new Set(stubs.map((s) => s.id))
      merged = merged.map((e) => {
        if (!stubIds.has(e.id)) return e
        const c = converted.find((x) => x.id === e.id)
        const have = (e.boundElements ?? []) as { id: string }[]
        const add = ((c?.boundElements ?? []) as { id: string }[]).filter((b) => !have.some((x) => x.id === b.id))
        return add.length === 0 ? e : { ...e, boundElements: [...have, ...add], version: (e.version ?? 1) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
      })
      merged = [...merged, ...(restoreElements(full as any, null) as unknown as El[]), ...converted.filter((e) => !stubIds.has(e.id))]
      diag.converted += converted.length - stubs.length
      diag.stubs += stubs.length
      const files = Object.values(scene.files).filter((f) => !sentFiles.current.has(f.id))
      if (files.length > 0) { a.addFiles(files); for (const f of files) sentFiles.current.add(f.id) }
      a.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
      seen.current = scene.agentRev
      known.current = hostIds
      diag.applied++
      if (pend.length > 0 || unsynced) send()
      else lastVersion.current = getSceneVersion(a.getSceneElementsIncludingDeleted())
    } catch (error) {
      diag.errors.push(`apply: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
      seen.current = scene.agentRev
    }
    diag.lastApplyMs = Math.round(performance.now() - t0)
  }, [ready, scene.agentRev, send])

  const onChange = useCallback((elements: readonly any[], _app: unknown, files: Record<string, unknown>) => {
    if (seen.current < 0) return
    const v = getSceneVersion(elements as any)
    const newFiles = Object.keys(files).some((id) => !sentFiles.current.has(id))
    if (v === lastVersion.current && !newFiles) return
    clearTimeout(timer.current)
    timer.current = setTimeout(send, 400)
  }, [send])
  useEffect(() => () => clearTimeout(timer.current), [])

  const onApi = useCallback((a: any) => { api.current = a; (window as any).__boardApi = a; setReady(true) }, [])
  return (
    <div style={{ height: 'calc(100vh - 24px)', minHeight: 200, position: 'relative' }} data-dw="board">
      <Excalidraw excalidrawAPI={onApi} onChange={onChange as any} />
    </div>
  )
}

const Board = defineComponent({
  name: 'Board',
  description: 'The Excalidraw board. scene: the answer of the query scene.',
  props: z.object({ scene: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const scene = props.scene as Scene | null | undefined
    if (scene === null || scene === undefined || !Array.isArray(scene.elements)) return <p className="text-xs text-muted-foreground">Loading the board.</p>
    return <BoardView scene={scene} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Board, slots: ['Card.children'] }] },
})
