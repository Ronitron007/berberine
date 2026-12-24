import type { Values } from 'berberine:widget'
import { z } from 'zod'
import * as scene from './scene'
import { action, changeScene, NAME, SLOT } from './state'
import { forMain, type StockActions } from './stock'

const STROKE = z.object({ id: z.string().min(1).max(60), points: z.array(z.number().int()).min(4).max(4002) })
const MAX_STROKES = 200

export const inkActions = [
  action({
    name: 'ink', kind: 'mutation', description: 'Add one freehand stroke of the user on top of a scene drawing. The page calls it. To read the strokes, call get and see inks.',
    args: z.object({ name: NAME, stroke: STROKE }),
    handler: async ({ name, stroke }, w): Promise<{ count: number }> => {
      const { inks } = await w.update((state) => ({ ...state, inks: { ...state.inks, [name]: [...(state.inks[name] ?? []), stroke].slice(-MAX_STROKES) } }))
      return { count: inks[name]?.length ?? 0 }
    },
  }),
  action({
    name: 'unink', kind: 'mutation', description: 'Take the last stroke of the user off a scene drawing, each stroke with all: true, or one stroke by its id.',
    args: z.object({ name: NAME, all: z.boolean().default(false), id: z.string().optional() }),
    handler: async ({ name, all, id }, w): Promise<{ count: number }> => {
      const { inks } = await w.update((state) => {
        const strokes = state.inks[name] ?? []
        const kept = id === undefined ? strokes.slice(0, -1) : strokes.filter((one) => one.id !== id)
        return { ...state, inks: { ...state.inks, [name]: all ? [] : kept } }
      })
      return { count: inks[name]?.length ?? 0 }
    },
  }),
] as const

export function portActions(stock: StockActions) {
  return [
    action({
      name: 'seen', kind: 'mutation', description: 'Only for the page: store what the page found when it drew a slot. An agent does not call it.',
      args: z.object({ rev: z.number().int(), errors: z.array(z.string().max(400)).max(20), slot: SLOT }),
      handler: async ({ rev, errors, slot }, w): Promise<null> => {
        if (slot === 'main') return stock('seen').handler({ rev, errors }, forMain(w))
        if (w.state.slots.scene.rev === rev) await changeScene(w, (view) => scene.seen(view, rev, errors))
        return null
      },
    }),
    action({
      name: 'set', kind: 'mutation', description: 'Set one or more ports to new values. The other ports keep their values.',
      args: z.object({ values: z.record(z.string(), z.unknown()) }),
      handler: (args, w): Promise<{ values: Values, valuesRev: number }> => stock('set').handler(args, forMain(w)),
    }),
    action({
      name: 'reset', kind: 'mutation', description: 'Set each port back to its start value. The drawings stay.',
      handler: (_args, w): Promise<{ values: Values, valuesRev: number }> => stock('reset').handler({}, forMain(w)),
    }),
    action({
      name: 'measured', kind: 'mutation', description: 'Only for the page: store what the page measures now. An agent does not call it.',
      args: z.object({ readings: z.record(z.string().max(40), z.string().max(80)) }),
      handler: (args, w): Promise<null> => stock('measured').handler(args, forMain(w)),
    }),
  ] as const
}
