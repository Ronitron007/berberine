/**
 * The board of the canvas: the Quickdraw editor in the whole window (`canvas.page`).
 * The host half holds the records. On each new answer of `get`, the page loads the records that it does not have into
 * its Store with the source "remote", so they stay out of the undo history of the operator and do not go back. Only
 * the changes with the source "user" (the input of the editor, undo, and redo) go back to the host with `sync`, 300 ms
 * after the last one.
 */
import './image-patch.ts'
import '@quickdrawjs/core/styles.css'
import { defineComponent } from '@openuidev/react-lang'
import { useCallback, useContext, useEffect, useMemo, useRef } from 'react'
import { z } from 'zod'
import { Quickdraw, Store, type BoardRecord, type Diff } from '@quickdrawjs/react'
import { widgetLibrary } from '@deepwidgets/shell/library'
import { ToolsContext, type CallTool } from './tools.ts'

interface Answer { records: BoardRecord[] }

const SYNC_DELAY_MS = 300

const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x))

function BoardView({ records, call }: { records: BoardRecord[], call: CallTool | null }) {
  const store = useMemo(() => new Store(), [])
  /** The ids that the operator changed and the host did not take yet, with the generation of the last change. */
  const dirty = useRef(new Map<string, number>())
  const gen = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    const host = new Map(records.map((rec) => [rec.id, rec]))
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
    call({ name: 'sync', arguments: { put: JSON.parse(JSON.stringify(put)) as unknown, removed } })
      .then(() => { for (const [id, g] of sent) if (dirty.current.get(id) === g) dirty.current.delete(id) })
      .catch((error: unknown) => { console.warn('canvas: the edits of the operator did not reach the host', error) })
  }, [call, store])

  useEffect(() => store.listen((diff) => {
    gen.current++
    for (const id of [...Object.keys(diff.added), ...Object.keys(diff.updated), ...Object.keys(diff.removed)]) dirty.current.set(id, gen.current)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SYNC_DELAY_MS)
  }, { source: 'user' }), [store, flush])
  useEffect(() => () => { clearTimeout(timer.current) }, [])

  // A read-only probe for the checks (`DSH_SMOKE_CANVAS`): the number of shapes that the board holds.
  useEffect(() => {
    const probe = { shapes: () => store.ids().filter((id) => store.get(id)?.typeName === 'shape').length }
    ;(window as unknown as { __dwCanvas?: typeof probe }).__dwCanvas = probe
  }, [store])

  return (
    <div style={{ height: 'calc(100vh - 24px)', minHeight: 200, position: 'relative' }} data-dw="canvas-board">
      <Quickdraw store={store} watermark={false} />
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
    return <BoardView records={answer.records} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Board, slots: ['Card.children'] }] },
})
