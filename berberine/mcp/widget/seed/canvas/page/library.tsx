import './image-patch.ts'
import '@quickdrawjs/core/styles.css'
import { defineComponent } from '@openuidev/react-lang'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { Quickdraw, Store, type BoardRecord, type Bounds, type Diff, type Editor } from '@quickdrawjs/react'
import { widgetLibrary } from '@berberine/shell/library'
import { ToolsContext, type CallTool } from './tools.ts'

interface View { count: number, box?: Bounds }
interface Answer { records: BoardRecord[], view?: View }

const SYNC_DELAY_MS = 300
const VIEW_MS = 300
const TOOLBAR_PX = 64
const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 16_000]

const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x))

function show(editor: Editor, box: Bounds): void {
  const { w, h } = editor.viewSize()
  const free = (size: number): number => Math.max(size - TOOLBAR_PX * 2, size / 2)
  const zoom = Math.min(1, free(w) / box.w, free(h) / box.h)
  const frame = { w: w / zoom, h: h / zoom }
  const isStill = document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  editor.followBounds({ x: box.x + (box.w - frame.w) / 2, y: box.y + (box.h - frame.h) / 2, ...frame }, { animate: isStill ? 0 : VIEW_MS })
}

function useAgentView(editor: Editor | null, view: View | undefined): void {
  const done = useRef(0)
  const latest = useRef(view)
  const isPressed = useRef(false)
  const showLatest = useCallback(() => {
    const next = latest.current
    if (editor === null || next?.box === undefined || next.count === done.current || isPressed.current) return
    const { w, h } = editor.viewSize()
    if (w <= 1 || h <= 1) return
    done.current = next.count
    show(editor, next.box)
  }, [editor])

  useEffect(() => {
    latest.current = view
    showLatest()
  }, [view, showLatest])

  useEffect(() => {
    if (editor === null) return
    const press = (event: PointerEvent): void => { if (event.button === 0) isPressed.current = true }
    let afterRelease: ReturnType<typeof setTimeout> | undefined
    const release = (): void => {
      isPressed.current = false
      clearTimeout(afterRelease)
      afterRelease = setTimeout(showLatest, 0)
    }
    const move = (event: PointerEvent): void => { if (isPressed.current && event.buttons === 0) release() }
    editor.container.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('pointermove', move, true)
    window.addEventListener('blur', release)
    const resized = new ResizeObserver(showLatest)
    resized.observe(editor.container)
    return () => {
      clearTimeout(afterRelease)
      resized.disconnect()
      editor.container.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('blur', release)
    }
  }, [editor, showLatest])
}

function useProbe(store: Store, editor: Editor | null): void {
  useEffect(() => {
    const probe = {
      shapes: () => store.ids().filter((id) => store.get(id)?.typeName === 'shape').length,
      view: () => editor?.viewportPageBounds(),
    }
    ;(window as unknown as { __dwCanvas?: typeof probe }).__dwCanvas = probe
  }, [store, editor])
}

function BoardView({ records, view, call }: { records: BoardRecord[], view: View | undefined, call: CallTool | null }) {
  const [editor, setEditor] = useState<Editor | null>(null)
  const store = useMemo(() => new Store(), [])
  const dirty = useRef(new Map<string, number>())
  const seen = useRef(new Map<string, BoardRecord>())
  const bases = useRef(new Map<string, BoardRecord | null>())
  const gen = useRef(0)
  const failures = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const host = new Map(records.map((rec) => [rec.id, rec]))
    seen.current = host
    const diff: Diff = { added: {}, updated: {}, removed: {} }
    for (const [id, rec] of host) {
      if (dirty.current.has(id)) continue
      const have = store.get(id)
      if (have === undefined) diff.added[id] = rec
      else if (stable(have) !== stable(rec)) diff.updated[id] = [have, rec]
    }
    for (const id of store.ids()) if (!host.has(id) && !dirty.current.has(id)) diff.removed[id] = store.get(id)!
    if ([diff.added, diff.updated, diff.removed].some((part) => Object.keys(part).length > 0)) store.applyDiff(diff, 'remote')
  }, [records, store])

  const flush = useCallback(() => {
    if (call === null || dirty.current.size === 0) return
    const sent = new Map(dirty.current)
    const put = [...sent.keys()].map((id) => store.get(id)).filter((rec): rec is BoardRecord => rec !== undefined)
    const removed = [...sent.keys()].filter((id) => !store.has(id))
    const from = Object.fromEntries([...sent.keys()].map((id) => [id, bases.current.get(id) ?? null]))
    const settle = (ok: boolean, reason: unknown) => {
      if (ok) {
        failures.current = 0
        for (const [id, g] of sent) if (dirty.current.get(id) === g) { dirty.current.delete(id); bases.current.delete(id) }
        return
      }
      const wait = RETRY_MS[failures.current++]
      if (wait !== undefined) {
        console.warn(`canvas: the edits of the operator did not reach the host; trying again in ${String(wait)} ms`, reason)
        clearTimeout(timer.current)
        timer.current = setTimeout(flush, wait)
        return
      }
      console.warn('canvas: the host kept refusing the edits of the operator; the board shows the records of the host', reason)
      failures.current = 0
      for (const id of sent.keys()) { dirty.current.delete(id); bases.current.delete(id) }
      const back = seen.current
      const diff: Diff = { added: {}, updated: {}, removed: {} }
      for (const id of sent.keys()) {
        const have = store.get(id)
        const host = back.get(id)
        if (host === undefined) { if (have !== undefined) diff.removed[id] = have }
        else if (have === undefined) diff.added[id] = host
        else diff.updated[id] = [have, host]
      }
      store.applyDiff(diff, 'remote')
    }
    call({ name: 'sync', arguments: { put: JSON.parse(JSON.stringify(put)) as unknown, removed, bases: JSON.parse(JSON.stringify(from)) as unknown } })
      .then((answer) => { const failed = (answer as { isError?: boolean } | null)?.isError === true; settle(!failed, failed ? answer : undefined) })
      .catch((error: unknown) => { settle(false, error) })
  }, [call, store])

  useEffect(() => store.listen((diff) => {
    gen.current++
    for (const id of [...Object.keys(diff.added), ...Object.keys(diff.updated), ...Object.keys(diff.removed)]) {
      if (!dirty.current.has(id)) bases.current.set(id, seen.current.get(id) ?? null)
      dirty.current.set(id, gen.current)
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SYNC_DELAY_MS)
  }, { source: 'user' }), [store, flush])
  useEffect(() => () => { clearTimeout(timer.current) }, [])

  useProbe(store, editor)
  useAgentView(editor, view)

  return (
    <div style={{ height: 'calc(100vh - 24px)', minHeight: 200, position: 'relative' }} data-brne="canvas-board">
      <Quickdraw store={store} watermark={false} onMount={setEditor} />
    </div>
  )
}

const Board = defineComponent({
  name: 'Board',
  description: 'The Quickdraw board of the canvas. answer: the answer of the query get with assets true.',
  props: z.object({ answer: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const answer = props.answer as Answer | null | undefined
    if (answer === null || answer === undefined || !Array.isArray(answer.records)) return <p className="text-xs text-muted-foreground">Loading the board.</p>
    return <BoardView records={answer.records} view={answer.view} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Board, slots: ['Card.children'] }] },
})
