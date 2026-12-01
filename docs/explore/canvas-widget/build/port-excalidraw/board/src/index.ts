/**
 * Board widget (spike): an Excalidraw whiteboard that the user and an agent both draw on.
 * The host half keeps the scene: full Excalidraw elements (written by the page) and `pending`, the agent input that
 * the page still has to convert. The host half cannot import @excalidraw/excalidraw, so the page converts the simple
 * input with convertToExcalidrawElements and writes the result back with the page-only mutation `sync`.
 * Agent update, remove, and clear change the stored elements here, with a version bump, so the page reconciles them.
 */
import type { WidgetContext } from 'deepwidgets:widget'
import { z } from 'zod'

const SLUG = 'board'

type El = Record<string, unknown> & { id: string, type: string, version?: number, isDeleted?: boolean }
interface Pending { rev: number, item: El }
interface FileRec { id: string, mimeType: string, dataURL: string, created: number }
interface State {
  elements: El[]
  files: Record<string, FileRec>
  pending: Pending[]
  /** Bumps on each agent change. The page applies the state when it sees a new agentRev. */
  agentRev: number
  /** The last agentRev that the page applied, and the count of page writes. */
  ack: number
  pageWrites: number
  nextId: number
}

const initialState: State = { elements: [], files: {}, pending: [], agentRev: 0, ack: 0, pageWrites: 0, nextId: 1 }

const SHAPES = ['rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'line', 'freedraw', 'image', 'frame'] as const
/** Simple input: an Excalidraw element skeleton, plus the shorthands label: "text", color, fill, and arrow from/to. */
const Input = z.looseObject({
  type: z.enum(SHAPES),
  id: z.string().min(1).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  text: z.string().optional(),
  label: z.union([z.string(), z.looseObject({ text: z.string() })]).optional(),
  color: z.string().optional(),
  fill: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
})
type InputT = z.infer<typeof Input>

const EDITABLE = ['x', 'y', 'width', 'height', 'angle', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'text', 'fontSize', 'link', 'locked'] as const

/** Turn the shorthands into an Excalidraw skeleton, and give it an id. Pure JSON: no package. */
function toSkeleton(input: InputT, id: string): El {
  const { color, fill, from, to, label, ...rest } = input
  const out: El = { ...rest, id }
  if (color !== undefined) out.strokeColor = color
  if (fill !== undefined) { out.backgroundColor = fill; out.fillStyle ??= 'solid' }
  if (label !== undefined) out.label = typeof label === 'string' ? { text: label } : label
  if (input.type === 'arrow' || input.type === 'line') {
    if (from !== undefined) out.start = { id: from }
    if (to !== undefined) out.end = { id: to }
    out.x ??= 0
    out.y ??= 0
  } else if (input.type !== 'text') {
    out.width ??= 160
    out.height ??= 80
  }
  if (out.x === undefined || out.y === undefined) throw new Error(`element ${id}: give x and y (an arrow may give from and to instead)`)
  if (input.type === 'text' && typeof out.text !== 'string') throw new Error(`element ${id}: a text element needs text`)
  return out
}

const live = (s: State) => s.elements.filter((e) => e.isDeleted !== true)
const nonce = () => Math.floor(Math.random() * 2 ** 31)
const bump = (e: El, change: Record<string, unknown>): El => ({ ...e, ...change, version: (e.version ?? 1) + 1, versionNonce: nonce(), updated: Date.now() })

function prepare(s: State, inputs: InputT[]): { items: El[], nextId: number } {
  // Deleted ids stay taken: a new element with an old id would lose the version race against the deleted copy.
  const taken = new Set([...s.elements.map((e) => e.id), ...s.pending.map((p) => p.item.id)])
  let nextId = s.nextId
  const items = inputs.map((input) => {
    let id = input.id
    if (id === undefined) { do id = `el${String(nextId++)}`; while (taken.has(id)) }
    if (taken.has(id)) throw new Error(`the id ${id} exists`)
    taken.add(id)
    return toSkeleton(input, id)
  })
  return { items, nextId }
}

/** Reconcile by element version, as Excalidraw does: the higher version wins, a tie keeps the host copy. */
function reconcile(host: El[], page: El[]): El[] {
  const byId = new Map(host.map((e) => [e.id, e]))
  for (const e of page) {
    const have = byId.get(e.id)
    if (have === undefined || (e.version ?? 0) > (have.version ?? 0)) byId.set(e.id, e)
  }
  return [...byId.values()]
}

const r = (n: unknown) => typeof n === 'number' ? Math.round(n) : '?'
function line(e: El, all: El[], pending = false): string {
  const bound = (e.boundElements as { id: string, type: string }[] | null | undefined) ?? []
  const labelId = bound.find((b) => b.type === 'text')?.id
  const label = labelId === undefined ? undefined : all.find((x) => x.id === labelId)?.text
  const text = e.type === 'text' ? e.text : label ?? (e.label as { text?: string } | undefined)?.text
  const start = (e.startBinding as { elementId?: string } | null | undefined)?.elementId ?? (e.start as { id?: string } | undefined)?.id
  const end = (e.endBinding as { elementId?: string } | null | undefined)?.elementId ?? (e.end as { id?: string } | undefined)?.id
  const cont = e.containerId === undefined || e.containerId === null ? '' : ` in=${String(e.containerId)}`
  return `${e.id} ${e.type} at=${String(r(e.x))},${String(r(e.y))} size=${String(r(e.width))}x${String(r(e.height))}${text === undefined ? '' : ` "${String(text)}"`}${start === undefined && end === undefined ? '' : ` ${start ?? '-'}->${end ?? '-'}`}${cont}${pending ? ' (pending)' : ''}`
}

const GUIDE = `Board: an Excalidraw whiteboard. Coordinates in scene px, origin top left, y down.
add {elements:[...]} takes simple input, converted by the board window with Excalidraw convertToExcalidrawElements:
  {type:"rectangle"|"ellipse"|"diamond", x, y, width?=160, height?=80, label?:"text", color?:"#hex" (stroke), fill?:"#hex", id?}
  {type:"text", x, y, text, fontSize?}
  {type:"arrow"|"line", from?:"<id>", to?:"<id>", label?, x?, y?, points?:[[0,0],[dx,dy]]}
  Any other Excalidraw skeleton field passes through (strokeWidth, roughness, fillStyle, strokeStyle, ...).
set {elements:[...]} replaces the scene with the same input, or with full Excalidraw elements (they have version).
update {changes:[{id, x?, y?, width?, height?, angle?, strokeColor?, backgroundColor?, text?, label?, ...}]}. label changes the bound text of a shape.
remove {ids:[...]} (a shape takes its bound label), clear {}. An id stays taken after a user deletes it.
Queries: tree (one line per element), get (full elements; files:true adds the image data).
New elements show as (pending) until the board window converts them; the window must be open.`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

const PROGRAM = `root = Card([Board(s)])
s = Query("scene", {}, {elements: [], files: {}, pending: [], agentRev: 0, ack: 0})
`

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: 'Board',
    catalog: 'board@1',
    window: { layer: 'normal', width: 960, height: 640, resizable: true },
    program: PROGRAM,
    initialState,
    actions: [
      {
        name: 'add', kind: 'mutation', args: z.object({ elements: z.array(Input).min(1) }),
        handler: async ({ elements }, w) => {
          const { items, nextId } = prepare(w.state, elements)
          const s = await w.update((st) => ({ ...st, nextId, agentRev: st.agentRev + 1, pending: [...st.pending, ...items.map((item) => ({ rev: st.agentRev + 1, item }))] }))
          return { added: items.map((i) => i.id), rev: s.agentRev, note: 'pending until the board window converts them' }
        },
      },
      {
        name: 'set', kind: 'mutation', args: z.object({ elements: z.array(z.looseObject({ type: z.string(), id: z.string().optional() })) }),
        handler: async ({ elements }, w) => {
          // The host drops the old elements. The page drops each element that it synced before and the host no longer has.
          const cleared = { ...w.state, elements: [], pending: [] }
          const full = elements.filter((e) => typeof e.version === 'number') as El[]
          const simple = elements.filter((e) => typeof e.version !== 'number').map((e) => Input.parse(e))
          const { items, nextId } = prepare(cleared, simple)
          const s = await w.update((st) => ({
            ...st, nextId, agentRev: st.agentRev + 1, elements: [],
            pending: [...full, ...items].map((item) => ({ rev: st.agentRev + 1, item })),
          }))
          return { count: elements.length, rev: s.agentRev }
        },
      },
      {
        name: 'update', kind: 'mutation',
        args: z.object({ changes: z.array(z.looseObject({ id: z.string(), label: z.string().optional() })).min(1) }),
        handler: async ({ changes }, w) => {
          let elements = [...w.state.elements]
          let pending = [...w.state.pending]
          for (const { id, label, ...change } of changes) {
            const fields = Object.fromEntries(Object.entries(change).filter(([k]) => (EDITABLE as readonly string[]).includes(k)))
            const ignored = Object.keys(change).filter((k) => !(EDITABLE as readonly string[]).includes(k))
            if (ignored.length > 0) throw new Error(`update ${id}: fields not editable: ${ignored.join(', ')}`)
            const p = pending.findIndex((x) => x.item.id === id)
            if (p >= 0) {
              pending[p] = { ...pending[p]!, item: { ...pending[p]!.item, ...fields, ...(label === undefined ? {} : { label: { text: label } }) } }
              continue
            }
            const i = elements.findIndex((e) => e.id === id && e.isDeleted !== true)
            if (i < 0) throw new Error(`unknown id ${id}`)
            const el = elements[i]!
            if (typeof fields.text === 'string') fields.originalText = fields.text
            elements[i] = bump(el, fields)
            if (label !== undefined) {
              const textId = ((el.boundElements as { id: string, type: string }[] | null | undefined) ?? []).find((b) => b.type === 'text')?.id
              const t = elements.findIndex((e) => e.id === textId)
              if (t < 0) throw new Error(`update ${id}: it has no label; give text on a text element`)
              elements[t] = bump(elements[t]!, { text: label, originalText: label })
            }
          }
          const s = await w.update((st) => ({ ...st, elements, pending, agentRev: st.agentRev + 1 }))
          return { updated: changes.map((c) => c.id), rev: s.agentRev }
        },
      },
      {
        name: 'remove', kind: 'mutation', args: z.object({ ids: z.array(z.string()).min(1) }),
        handler: async ({ ids }, w) => {
          const gone = new Set(ids)
          for (const e of live(w.state)) if (typeof e.containerId === 'string' && gone.has(e.containerId)) gone.add(e.id)
          const removed = [...gone].filter((id) => w.state.elements.some((e) => e.id === id && e.isDeleted !== true) || w.state.pending.some((p) => p.item.id === id))
          const s = await w.update((st) => ({
            ...st, agentRev: st.agentRev + 1,
            elements: st.elements.filter((e) => !gone.has(e.id)),
            pending: st.pending.filter((p) => !gone.has(p.item.id)),
          }))
          return { removed, rev: s.agentRev }
        },
      },
      {
        name: 'clear', kind: 'mutation',
        handler: async (_args, w) => {
          const s = await w.update((st) => ({ ...st, agentRev: st.agentRev + 1, pending: [], elements: [] }))
          return { rev: s.agentRev }
        },
      },
      {
        // Called by the page only: the scene after the user drew, or after the page converted the pending input.
        name: 'sync', kind: 'mutation',
        args: z.object({ elements: z.array(z.looseObject({ id: z.string(), type: z.string() })), files: z.record(z.string(), z.looseObject({ id: z.string(), mimeType: z.string(), dataURL: z.string() })).optional(), ack: z.number().int() }),
        handler: async ({ elements, files, ack }, w) => {
          const s = await w.update((st) => ({
            ...st,
            elements: reconcile(st.elements, elements as El[]),
            files: { ...st.files, ...(files as Record<string, FileRec> | undefined) },
            pending: st.pending.filter((p) => p.rev > ack),
            ack: Math.max(st.ack, ack),
            pageWrites: st.pageWrites + 1,
          }))
          return { count: live(s).length, pending: s.pending.length }
        },
      },
      {
        name: 'get', kind: 'query', args: z.object({ files: z.boolean().optional(), deleted: z.boolean().optional() }),
        handler: ({ files, deleted }, w) => {
          const s = w.state
          return {
            elements: deleted === true ? s.elements : live(s),
            pending: s.pending.map((p) => p.item),
            files: files === true ? s.files : Object.keys(s.files),
            agentRev: s.agentRev, ack: s.ack, pageWrites: s.pageWrites,
          }
        },
      },
      {
        name: 'tree', kind: 'query',
        handler: (_args, w) => {
          const s = w.state
          const all = live(s)
          return { count: all.length, pending: s.pending.length, lines: [...all.map((e) => line(e, all)), ...s.pending.map((p) => line(p.item, all, true))] }
        },
      },
      { name: 'guide', kind: 'query', handler: () => ({ guide: GUIDE }) },
      { name: 'scene', kind: 'query', handler: (_args, w) => w.state },
    ],
  })
}
