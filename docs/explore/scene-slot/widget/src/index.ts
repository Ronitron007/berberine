/**
 * A 3D scene in a Slot (`scene_slot`). The slot `scene` holds programs of threejs-lang, and the slot `main` holds controls.
 * Both slots use the same actions. `ctx.slot` answers for `main`, and `scene.ts` answers for `scene`.
 */
import type { Port, SlotState, Values, WidgetContext } from 'berberine:widget'
import { z } from 'zod'
import * as scene from './scene'

const SLUG = 'scene-slot'
const ABOUT = 'A 3D scene that an agent draws and streams in the slot "scene", with controls for it in the slot "main". Use it to show an object or how a thing works.'
const PORTS: Port[] = [
  { id: 'explode', kind: 'number', label: 'Pull apart', min: 0, max: 1, step: 0.01, start: 0, hint: 'For options.explode of a Group. 0 is together, 1 is apart.' },
  { id: 'spin', kind: 'number', label: 'Turn', min: 0, max: 5, step: 0.1, start: 0, hint: 'For options.spin of a Figure: turns in 10 seconds.' },
]
const PORT_IDS = PORTS.map((port) => port.id)

interface State {
  values: Values
  valuesRev: number
  readings?: Record<string, string>
  slots: { main: SlotState['slots'][string], scene: scene.SceneView }
}

const PROGRAM = 'root = Card([Scene(s)])\ns = Query("get", {}, {})\n'
const NAME = z.string().min(1).max(40)
const TEXT = z.string().min(1).max(40_000)
const SLOT = z.enum(['main', 'scene']).default('main').describe('the id of the slot. Without it, "main"')
const PARTIAL = z.boolean().default(false).describe('only for the slot "scene": true when more text follows')

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const [get, guide, set, reset, measured, seen, draw, edit, open, drop] = pick(ctx)

  /** The state for a stock action, which knows no slot `scene`. */
  const stock = (state: State): SlotState => ({ ...state, slots: { main: state.slots.main } })
  interface Scope { readonly state: State, update(fn: (state: State) => State): Promise<State>, readonly signal: AbortSignal, attention(): void }
  const forMain = (w: Scope) => ({
    signal: w.signal,
    attention: () => { w.attention() },
    get state() { return stock(w.state) },
    update: async (fn: (state: SlotState) => SlotState) => stock(await w.update((state) => {
      const next = fn(stock(state))
      return { ...next, slots: { main: next.slots.main ?? state.slots.main, scene: state.slots.scene } }
    })),
  })
  const change = async (w: Scope, fn: (view: scene.SceneView) => scene.SceneView): Promise<{ rev: number }> => {
    const next = await w.update((state) => ({ ...state, slots: { ...state.slots, scene: fn(state.slots.scene) } }))
    return { rev: next.slots.scene.rev }
  }

  const start = ctx.slot.start(PORTS)
  const initialState: State = { ...start, slots: { main: start.slots.main ?? { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } }, scene: scene.EMPTY } }

  ctx.widgets.register({
    slug: SLUG,
    title: '3D scene',
    about: ABOUT,
    catalog: 'scene-slot@1',
    program: PROGRAM,
    window: { layer: 'normal', width: 560, height: 520, resizable: true, icon: { lucide: 'box' }, color: '#2F6B5E' },
    initialState,
    actions: [
      {
        name: 'get', kind: 'query', description: 'Give the ports, the value of each port, and the two slots with their drawings and revs.',
        handler: (_args, w): State & { ports: Port[] } => {
          const main = get.handler({}, forMain(w))
          return { ...w.state, ports: main.ports, slots: { main: main.slots.main ?? w.state.slots.main, scene: w.state.slots.scene } }
        },
      },
      {
        name: 'guide', kind: 'query', description: 'Give the text that tells how to draw in a slot: slot "scene" for the 3D language, "main" for the controls. Read it before draw.',
        args: z.object({ slot: SLOT }),
        handler: ({ slot }, w): { guide: string } => (slot === 'scene' ? { guide: scene.guide(PORT_IDS) } : { guide: `This widget has two slots. The 3D scene is the slot "scene": call guide again with slot: "scene" for its language. The text below is for the slot "main", with the controls.\n\n${guide.handler({}, forMain(w)).guide}` }),
      },
      {
        name: 'draw', kind: 'mutation', description: 'Show a drawing in a slot from the whole program text, under a name. For the slot "scene", partial: true streams it.',
        args: z.object({ name: NAME, screen: TEXT, slot: SLOT, partial: PARTIAL }),
        handler: async ({ name: title, screen, slot, partial }, w): Promise<{ rev: number, validated: boolean }> => (slot === 'scene'
          ? { ...await change(w, (view) => scene.draw(view, title, screen, partial, PORT_IDS)), validated: !partial }
          : draw.handler({ name: title, screen }, forMain(w))),
      },
      {
        name: 'edit', kind: 'mutation', description: 'Change a part of the open drawing of a slot: send only the statements that change or are new.',
        args: z.object({ change: TEXT, rev: z.number().int().optional(), slot: SLOT, partial: PARTIAL }),
        handler: async ({ change: text, rev, slot, partial }, w): Promise<{ rev: number, validated: boolean }> => (slot === 'scene'
          ? { ...await change(w, (view) => scene.edit(view, text, rev, partial, PORT_IDS)), validated: !partial }
          : edit.handler({ change: text, rev }, forMain(w))),
      },
      {
        name: 'stop', kind: 'mutation', description: 'Stop the partial drawing of the slot "scene". It keeps the parts that it has.',
        handler: (_args, w): Promise<{ rev: number }> => change(w, scene.stop),
      },
      {
        name: 'open', kind: 'mutation', description: 'Show an earlier drawing of a slot again, by its name.',
        args: z.object({ name: NAME, slot: SLOT }),
        handler: ({ name: title, slot }, w): Promise<{ rev: number }> => (slot === 'scene' ? change(w, (view) => scene.open(view, title)) : open.handler({ name: title }, forMain(w))),
      },
      {
        name: 'drop', kind: 'mutation', description: 'Take a drawing out of a slot, by its name.',
        args: z.object({ name: NAME, slot: SLOT }),
        handler: ({ name: title, slot }, w): Promise<{ rev: number }> => (slot === 'scene' ? change(w, (view) => scene.drop(view, title)) : drop.handler({ name: title }, forMain(w))),
      },
      {
        name: 'seen', kind: 'mutation', description: 'Only for the page: store what the page found when it drew a slot. An agent does not call it.',
        args: z.object({ rev: z.number().int(), errors: z.array(z.string().max(400)).max(20), slot: SLOT }),
        handler: async ({ rev, errors, slot }, w): Promise<null> => {
          if (slot === 'main') return seen.handler({ rev, errors }, forMain(w))
          if (w.state.slots.scene.rev === rev) await change(w, (view) => scene.seen(view, rev, errors))
          return null
        },
      },
      {
        name: 'set', kind: 'mutation', description: 'Set one or more ports to new values. The other ports keep their values.',
        args: z.object({ values: z.record(z.string(), z.unknown()) }),
        handler: (args, w): Promise<{ values: Values, valuesRev: number }> => set.handler(args, forMain(w)),
      },
      {
        name: 'reset', kind: 'mutation', description: 'Set each port back to its start value. The drawings stay.',
        handler: (_args, w): Promise<{ values: Values, valuesRev: number }> => reset.handler({}, forMain(w)),
      },
      {
        name: 'measured', kind: 'mutation', description: 'Only for the page: store what the page measures now. An agent does not call it.',
        args: z.object({ readings: z.record(z.string().max(40), z.string().max(80)) }),
        handler: (args, w): Promise<null> => measured.handler(args, forMain(w)),
      },
    ],
  })
}

/** The stock actions of `ctx.slot`, by name. */
function pick(ctx: WidgetContext) {
  const all = ctx.slot.actions(PORTS, ABOUT)
  type All = typeof all[number]
  const by = <N extends All['name']>(wanted: N) => {
    const found = all.find((one) => one.name === wanted)
    if (found === undefined) throw new Error(`ctx.slot has no action ${wanted}`)
    return found as Extract<All, { name: N | string }>
  }
  return [
    by('get') as typeof all[0], by('guide') as typeof all[1], by('set') as typeof all[2], by('reset') as typeof all[2], by('measured') as typeof all[3],
    by('seen') as typeof all[3], by('draw') as typeof all[4], by('edit') as typeof all[4], by('open') as typeof all[5], by('drop') as typeof all[5],
  ] as const
}
