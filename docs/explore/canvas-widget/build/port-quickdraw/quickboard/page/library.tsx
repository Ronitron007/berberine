/**
 * The board component: the Quickdraw editor in the whole window.
 * The host half holds the records. On each new state, the page loads the records it does not have into its Store
 * with source "remote", so they are not in the user's undo history and are not sent back. Only the changes with
 * source "user" (the editor's own input, undo, and redo) go back to the host with `sync`, debounced 300 ms.
 */
import './image-patch.ts'
import '@quickdrawjs/core/styles.css'
import { defineComponent } from '@openuidev/react-lang'
import { useCallback, useContext, useEffect, useMemo, useRef } from 'react'
import { z } from 'zod'
import { Quickdraw, Store, type BoardRecord, type Diff, type Editor } from '@quickdrawjs/react'
import { widgetLibrary } from '@deepwidgets/shell/library'
import { ToolsContext, type CallTool } from './tools.ts'
import { imagePatch } from './image-patch.ts'

interface Scene { records: Record<string, BoardRecord>, agentRev: number, userWrites: number }

/** Diagnostics for the spike, read over the debug port. */
const diag = { applied: 0, remotePuts: 0, remoteRemoves: 0, syncs: 0, userDiffs: 0, saves: [] as number[], errors: [] as string[], lastApplyMs: 0, imagePatch, editor: null as Editor | null, store: null as Store | null }
;(window as unknown as { __qb: typeof diag }).__qb = diag

const stable = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x !== null && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : x))

function BoardView({ scene, call }: { scene: Scene, call: CallTool | null }) {
  const store = useMemo(() => new Store(), [])
  diag.store = store
  /** Ids that the user changed and the host has not taken yet, with the generation of the last change. */
  const dirty = useRef(new Map<string, number>())
  const gen = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Load the host records: each record that differs and is not dirty.
  useEffect(() => {
    const t0 = performance.now()
    const diff: Diff = { added: {}, updated: {}, removed: {} }
    for (const [id, rec] of Object.entries(scene.records)) {
      if (dirty.current.has(id)) continue
      const have = store.get(id)
      if (have === undefined) diff.added[id] = rec
      else if (stable(have) !== stable(rec)) diff.updated[id] = [have, rec]
    }
    for (const id of store.ids()) if (!(id in scene.records) && !dirty.current.has(id)) diff.removed[id] = store.get(id)!
    const n = [diff.added, diff.updated, diff.removed].map((x) => Object.keys(x).length)
    if (n.some((k) => k > 0)) {
      store.applyDiff(diff, 'remote')
      diag.remotePuts += n[0]! + n[1]!
      diag.remoteRemoves += n[2]!
    }
    diag.applied++
    diag.lastApplyMs = Math.round(performance.now() - t0)
  }, [scene, store])

  const flush = useCallback(() => {
    if (call === null || dirty.current.size === 0) return
    const sent = new Map(dirty.current)
    const put = [...sent.keys()].map((id) => store.get(id)).filter((r): r is BoardRecord => r !== undefined)
    const removed = [...sent.keys()].filter((id) => !store.has(id))
    diag.syncs++
    call({ name: 'sync', arguments: { put: JSON.parse(JSON.stringify(put)) as unknown, removed } })
      .then(() => { for (const [id, g] of sent) if (dirty.current.get(id) === g) dirty.current.delete(id) })
      .catch((error: unknown) => { diag.errors.push(`sync: ${String(error)}`) })
  }, [call, store])

  // Send the user's changes back.
  useEffect(() => store.listen((diff) => {
    diag.userDiffs++
    gen.current++
    for (const id of [...Object.keys(diff.added), ...Object.keys(diff.updated), ...Object.keys(diff.removed)]) dirty.current.set(id, gen.current)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 300)
  }, { source: 'user' }), [store, flush])
  useEffect(() => () => { clearTimeout(timer.current) }, [])

  const onMount = useCallback((editor: Editor) => { diag.editor = editor }, [])
  // The toolbar export: keep the PNG in the page (a download would open a save dialog in the app).
  const onSave = useCallback((blob: Blob) => { diag.saves.push(blob.size) }, [])
  return (
    <div style={{ height: 'calc(100vh - 24px)', minHeight: 200, position: 'relative' }} data-dw="quickboard">
      <Quickdraw store={store} watermark={false} onMount={onMount} onSave={onSave} />
    </div>
  )
}

const Board = defineComponent({
  name: 'Board',
  description: 'The Quickdraw board. scene: the answer of the query scene.',
  props: z.object({ scene: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const scene = props.scene as Scene | null | undefined
    if (scene === null || scene === undefined || typeof scene.records !== 'object') return <p className="text-xs text-muted-foreground">Loading the board.</p>
    return <BoardView scene={scene} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Board, slots: ['Card.children'] }] },
})
