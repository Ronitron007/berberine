/**
 * The actions of a slot widget (composable slot, unit `slot.host`, spec S2, S4, S7b, S10), in the shape of the actions of
 * the runtime. `get`, `guide`, `set`, `reset`, and `measured` act on the widget. `draw`, `edit`, `open`, `drop`, and
 * `seen` act on one slot, `main` when the call names none. Each handler reads the state through `normalize`, so flat
 * state of the prototype reads as nested, and the first write of a slot action stores the nested state. A refusal throws
 * a {@link SlotRefusal}, so the call commits nothing: a handler that returned the state unchanged would still store a new
 * rev. The wire answers are those of the contract between the host and the page.
 * @module @berberine/widgets/composable/actions
 */
import { z } from 'zod'
import { readyCatalog, unavailableText, type SlotCatalog } from './catalog.ts'
import { isFlat, isNested, normalize } from './normalize.ts'
import { mergeChange } from './patch.ts'
import { SlotRefusal, type ActionKind, type ActionKinds, type Check, type Drawing, type Port, type SlotState, type SlotView, type Values } from './types.ts'
import { validate } from './validate.ts'
import { fitAll, guideText, startValues } from './values.ts'

/** The most drawings of one slot. A new drawing takes the place of the oldest one. */
export const MAX_DRAWINGS = 6

/** The actions of the widget whose call runs now, by name. */
export type RunningActions = ReadonlyMap<string, { readonly kind: ActionKind, readonly handler?: unknown }>

/** What the slot helpers of one runtime share: the catalog, and the actions of the widget whose call runs now. */
export interface SlotEnv {
  readonly catalog: SlotCatalog
  /** The actions of the widget whose call runs now, or undefined outside a call. Only the runtime gives it. */
  readonly running: () => RunningActions | undefined
}

/** What a slot handler uses of `w`, the scope of its call. */
export interface SlotScope {
  readonly state: unknown
  update(fn: (state: SlotState) => SlotState): Promise<SlotState>
}

/** One slot action, in the shape of `WidgetAction` of the runtime. */
export interface SlotAction<A = unknown> {
  readonly name: string
  readonly kind: ActionKind
  /** What the action does, in one line (`contract.description`). */
  readonly description: string
  readonly args?: z.ZodType<A>
  handler(this: void, args: A, w: SlotScope): unknown
}

/** The kind of each slot action: the action map outside a call, at `apply`. */
const SLOT_ACTION_KINDS = [
  ['get', 'query'], ['guide', 'query'],
  ['set', 'mutation'], ['reset', 'mutation'], ['measured', 'mutation'],
  ['draw', 'mutation'], ['edit', 'mutation'], ['open', 'mutation'], ['drop', 'mutation'], ['seen', 'mutation'],
] as const

/**
 * The slot helpers of one runtime: its {@link SlotEnv}, and the ports of each slot action that it made, by the handler.
 * `check` reads the ports of the widget of the running call there. The map lives as long as the helpers of the runtime.
 */
export interface SlotHost extends SlotEnv {
  readonly owned: WeakMap<object, readonly Port[]>
}

/** The actions of the running call, else the slot actions. */
export const kindsOf = (env: SlotEnv): ActionKinds => env.running() ?? new Map(SLOT_ACTION_KINDS.map(([name, kind]) => [name, { kind }]))

/** The ports of the slot actions of the widget whose call runs now. None outside a call. */
export function runningPorts(host: SlotHost): readonly Port[] {
  for (const action of host.running()?.values() ?? []) {
    const ports = typeof action.handler === 'function' ? host.owned.get(action.handler) : undefined
    if (ports !== undefined) return ports
  }
  return []
}

/** The reads and checks that the handlers of one widget share. */
interface Kit {
  readonly ports: readonly Port[]
  /** The nested state. Throws for state of another shape, and for flat state while the catalog is unavailable. */
  current(state: unknown): SlotState
  /** Current registration and port ids for a saved verdict. */
  signature(): string
  /** Page view of the saved drawings, checked against the running widget. */
  read(state: unknown): SlotState
  /** The check of a drawing with the ports of the widget and the actions of the running call. */
  check(text: string): Check
  /** The id of a slot: `main` for none. Throws for an id that the widget does not have. */
  slot(id: string | undefined): string
  readonly slots: readonly string[]
}

/** Only the action names, kinds and port ids affect registration-dependent checks. */
function signature(actions: ActionKinds, ids: readonly string[]): string {
  return JSON.stringify([Array.from(actions.keys()).sort().map(name => [name, actions.get(name)?.kind]), [...ids].sort()])
}

function kitOf(env: SlotEnv, ports: readonly Port[], slots: readonly string[]): Kit {
  const ids = ports.map((port) => port.id)
  const check = (text: string): Check => validate(readyCatalog(env.catalog), text, { ports: ids, actions: kindsOf(env) })
  // Each kit belongs to one catalog and port list. Keep only the last six results for this registration.
  const cache = new Map<string, Check>()
  let previous = ''
  const readDrawing = (drawing: Drawing, key: string): Drawing => {
    const { checkedAgainst, ...visible } = drawing
    if (!env.catalog.ok) {
      if (drawing.validated && checkedAgainst === key) return visible
      return { ...visible, validated: false, validationErrors: [unavailableText(env.catalog.reason)] }
    }
    let result = cache.get(drawing.text)
    if (!result) {
      result = check(drawing.text)
      if (cache.size >= MAX_DRAWINGS) cache.delete(cache.keys().next().value ?? '')
      cache.set(drawing.text, result)
    }
    return { ...visible, validated: result.ok, validationErrors: [...result.errors] }
  }
  return {
    ports,
    slots,
    check,
    signature: () => signature(kindsOf(env), ids),
    read(state) {
      const now = this.current(state)
      const key = this.signature()
      if (key !== previous) {
        cache.clear()
        previous = key
      }
      const views = Object.entries(now.slots).map(([id, view]): [string, SlotView] => [
        id, { ...view, drawings: view.drawings.map(drawing => readDrawing(drawing, key)) },
      ])
      return { ...now, slots: Object.fromEntries(views) }
    },
    current(state) {
      if (isNested(state)) return state
      if (!isFlat(state)) throw new SlotRefusal('the state of this widget is not the state of a slot. Its initialState must be ctx.slot.start(PORTS).')
      readyCatalog(env.catalog)
      return normalize(state, check, this.signature())
    },
    slot(id) {
      const chosen = id ?? 'main'
      if (!slots.includes(chosen)) throw new SlotRefusal(`there is no slot "${chosen}". The slots are: ${JSON.stringify(slots)}. Nothing changed.`)
      return chosen
    },
  }
}

const viewOf = (state: SlotState, id: string): SlotView => state.slots[id] ?? { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } }
const withView = (state: SlotState, id: string, view: SlotView): SlotState => ({ ...state, slots: { ...state.slots, [id]: view } })
const refusal = (name: string, errors: readonly string[]): SlotRefusal =>
  new SlotRefusal(`the drawing "${name}" did not pass the check. Nothing changed. Fix these and send it again:\n- ${errors.join('\n- ')}`)

/** The drawing `name` of a slot. Throws when the slot has no such drawing. */
function named(view: SlotView, name: string): Drawing {
  const drawing = view.drawings.find((one) => one.name === name)
  if (drawing === undefined) throw new SlotRefusal(`there is no drawing "${name}". The drawings are: ${view.drawings.map((one) => one.name).join(', ') || 'none'}. Nothing changed.`)
  return drawing
}

/**
 * The slot with `text` as the drawing `name`, open, at the next rev. A new drawing, and a draw of an old name, takes the
 * values of now as its `before`. An edit keeps the `before` of the drawing.
 */
function show(view: SlotView, checkedAgainst: string, values: Values, name: string, text: string, before: Values = values): SlotView {
  const drawing: Drawing = { name, text, before, checkedAgainst, validated: true, validationErrors: [] }
  const old = view.drawings.some((one) => one.name === name)
  const drawings = old ? view.drawings.map((one) => (one.name === name ? drawing : one)) : [...view.drawings, drawing].slice(-MAX_DRAWINGS)
  return { ...view, drawings, open: name, rev: view.rev + 1 }
}

const NAME = z.string().min(1).max(40)
const TEXT = z.string().min(1).max(40_000)
const SLOT = z.string().min(1).max(40).optional().describe('the id of the slot. Without it, "main"')

/** Keep the type of the args of one action, and give it the shape of the list. */
const define = <A>(action: SlotAction<A>): SlotAction => action

/**
 * The queries: `get` and `guide`. `look` is gone (`listen_loop.shown`): `widget_call` of `draw` and `edit` waits for the
 * `seen` of the page, and `get` gives the rest.
 */
function queries(env: SlotEnv, kit: Kit, about: string): SlotAction[] {
  return [
    define({ name: 'get', kind: 'query', description: 'Give the ports, the value of each port, the readings, and each slot with its drawings and rev.', handler: (_args: unknown, w) => ({ ...kit.read(w.state), ports: [...kit.ports] }) }),
    define({
      name: 'guide', kind: 'query', description: 'Give the text that tells what the widget is, its ports, and the parts to draw with. Read it before draw.',
      handler: () => ({ guide: guideText(about, kit.ports, kit.slots, env.catalog.ok ? env.catalog.partsGuide : unavailableText(env.catalog.reason)) }),
    }),
  ]
}

/** The writes of the values and the readings: `set`, `reset`, and `measured`. `set` and `reset` answer the whole values. */
function valueWrites(kit: Kit): SlotAction[] {
  const write = async (w: SlotScope, change: (values: Values) => Values): Promise<{ values: Values, valuesRev: number }> => {
    kit.current(w.state)
    const next = await w.update((state) => {
      const now = kit.current(state)
      return { ...now, values: change(now.values), valuesRev: now.valuesRev + 1 }
    })
    return { values: next.values, valuesRev: next.valuesRev }
  }
  return [
    define({
      name: 'set', kind: 'mutation', description: 'Set one or more ports to new values. The other ports keep their values. A number out of the range goes to the end of the range.',
      args: z.object({ values: z.record(z.string(), z.unknown()) }).describe('set one or more ports. A number out of the range goes to the end of the range. It answers all the values and valuesRev'),
      handler: ({ values }, w) => {
        const fitted = fitAll(kit.ports, values)
        return write(w, (now) => ({ ...now, ...fitted }))
      },
    }),
    define({ name: 'reset', kind: 'mutation', description: 'Set each port back to its start value. The drawings stay.', handler: (_args: unknown, w) => write(w, () => startValues(kit.ports)) }),
    define({
      name: 'measured', kind: 'mutation', description: 'Only for the page: store what the engine measures now. An agent does not call it.',
      args: z.object({ readings: z.record(z.string().max(40), z.string().max(80)) }).describe('only for the page: what the engine measures now'),
      handler: async ({ readings }, w) => {
        kit.current(w.state)
        await w.update((state) => ({ ...kit.current(state), readings }))
        return null
      },
    }),
  ]
}

/** The writes of a drawing: `draw` and `edit`. Both need the catalog. */
function drawingWrites(env: SlotEnv, kit: Kit): SlotAction[] {
  return [
    define({
      name: 'draw', kind: 'mutation', description: 'Show new controls in a slot from the whole program text, under a name. A draw of an old name replaces that drawing. To change a part, use edit.',
      args: z.object({ name: NAME.describe('a short title, for example "Dirty bass"'), screen: TEXT.describe('the OpenUI text of the controls, with a root statement'), slot: SLOT }).describe('draw controls in the slot. Call guide first'),
      handler: async ({ name, screen, slot }, w) => {
        readyCatalog(env.catalog)
        const id = kit.slot(slot)
        kit.current(w.state)
        const result = kit.check(screen)
        if (!result.ok) throw refusal(name, result.errors)
        const next = await w.update((state) => {
          const now = kit.current(state)
          return withView(now, id, show(viewOf(now, id), kit.signature(), now.values, name, screen))
        })
        return { rev: viewOf(next, id).rev, validated: true }
      },
    }),
    define({
      name: 'edit', kind: 'mutation', description: 'Change a part of the open drawing: send only the statements that change or are new. For a whole new drawing, use draw.',
      args: z.object({ change: TEXT.describe('only the statements that change or are new'), rev: z.number().int().optional().describe('the rev of your last draw or edit: the edit is refused when the slot changed since'), slot: SLOT }).describe('change a part of the open drawing'),
      handler: async ({ change, rev, slot }, w) => {
        const catalog = readyCatalog(env.catalog)
        const id = kit.slot(slot)
        const openAtStart = viewOf(kit.current(w.state), id).open
        const next = await w.update((state) => {
          const now = kit.current(state)
          const view = viewOf(now, id)
          if (rev !== undefined && rev !== view.rev) throw new SlotRefusal(`the slot changed after rev ${String(rev)}: it is at rev ${String(view.rev)}, with "${view.open}" open. Nothing changed. Call get, and send the edit again with rev ${String(view.rev)}.`)
          if (view.open !== openAtStart) throw new SlotRefusal(`the open drawing changed from "${openAtStart}" to "${view.open}". Nothing changed. Call get, and send the edit again.`)
          const drawing = named(view, view.open)
          const text = mergeChange(catalog, drawing.text, change)
          const result = kit.check(text)
          if (!result.ok) throw refusal(drawing.name, result.errors)
          return withView(now, id, show(view, kit.signature(), now.values, drawing.name, text, drawing.before))
        })
        return { rev: viewOf(next, id).rev, validated: true }
      },
    }),
  ]
}

/** The writes of the slot itself: `open`, `drop`, and `seen`. */
function slotWrites(kit: Kit): SlotAction[] {
  const change = async (w: SlotScope, slot: string | undefined, fn: (view: SlotView) => SlotView): Promise<{ rev: number }> => {
    const id = kit.slot(slot)
    const next = await w.update((state) => {
      const now = kit.current(state)
      return withView(now, id, fn(viewOf(now, id)))
    })
    return { rev: viewOf(next, id).rev }
  }
  return [
    define({
      name: 'open', kind: 'mutation', description: 'Show an earlier drawing of the slot again, by its name.', args: z.object({ name: NAME, slot: SLOT }).describe('show an earlier drawing again'),
      handler: ({ name, slot }, w) => change(w, slot, (view) => {
        named(view, name)
        return { ...view, open: name, rev: view.rev + 1 }
      }),
    }),
    define({
      name: 'drop', kind: 'mutation', description: 'Take a drawing out of the slot, by its name. When it was open, the newest other drawing opens.', args: z.object({ name: NAME, slot: SLOT }).describe('take a drawing away'),
      handler: ({ name, slot }, w) => change(w, slot, (view) => {
        named(view, name)
        const drawings = view.drawings.filter((one) => one.name !== name)
        return { ...view, drawings, open: view.open === name ? drawings.at(-1)?.name ?? '' : view.open, rev: view.rev + 1 }
      }),
    }),
    define({
      name: 'seen', kind: 'mutation', description: 'Only for the page: store what the page found when it drew the slot. An agent does not call it.',
      args: z.object({ rev: z.number().int(), errors: z.array(z.string().max(400)).max(20), slot: SLOT }).describe('only for the page: what the page found when it drew the slot. A rev that is not the rev of the slot changes nothing'),
      handler: async ({ rev, errors, slot }, w) => {
        const id = kit.slot(slot)
        if (viewOf(kit.current(w.state), id).rev !== rev) return null
        await change(w, id, (view) => ({ ...view, seen: { rev, errors } }))
        return null
      },
    }),
  ]
}

/**
 * The slot actions of a widget with `ports`. `about` tells an agent what the widget is. `slots` are the ids of its slots.
 */
export function slotActions(host: SlotHost, ports: readonly Port[], about: string, slots: readonly string[] = ['main']): SlotAction[] {
  const kit = kitOf(host, [...ports], [...slots])
  const actions = [...queries(host, kit, about), ...valueWrites(kit), ...drawingWrites(host, kit), ...slotWrites(kit)]
  for (const action of actions) host.owned.set(action.handler, kit.ports)
  return actions
}

/**
 * The nested start state of a slot widget: each port at its start value, `valuesRev` 0, and the slot `main` at rev 1.
 * A first drawing is checked as a `draw` is, with the slot actions as the action map, and it opens.
 * @throws {SlotRefusal} for a first drawing that does not pass, or that comes while the catalog is unavailable.
 */
export function startState(env: SlotEnv, ports: readonly Port[], first?: { name: string, text: string }): SlotState {
  if (first !== undefined) {
    if (!NAME.safeParse(first.name).success) throw new SlotRefusal('the first drawing name must have 1 to 40 characters')
    const result = validate(readyCatalog(env.catalog), first.text, { ports: ports.map((port) => port.id), actions: kindsOf(env) })
    if (!result.ok) throw refusal(first.name, result.errors)
  }
  const drawings: Drawing[] = first === undefined ? [] : [{ name: first.name, text: first.text, checkedAgainst: signature(kindsOf(env), ports.map(port => port.id)), before: startValues(ports), validated: true, validationErrors: [] }]
  return { values: startValues(ports), valuesRev: 0, slots: { main: { drawings, open: first?.name ?? '', rev: 1, seen: { rev: 0, errors: [] } } } }
}
