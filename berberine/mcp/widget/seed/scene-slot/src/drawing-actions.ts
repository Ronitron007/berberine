import type { Port } from 'berberine:widget'
import { z } from 'zod'
import * as scene from './scene'
import { action, changeScene, NAME, PARTIAL, PORT_IDS, SLOT, TEXT, type State } from './state'
import { forMain, type StockActions } from './stock'

const MAIN_GUIDE = 'This widget has two slots. The 3D scene is the slot "scene": call guide again with slot: "scene" for its language. The text below is for the slot "main", with the controls.'

export function readActions(stock: StockActions) {
  return [
    action({
      name: 'get', kind: 'query', description: 'Give the ports, the value of each port, and the two slots with their drawings and revs.',
      handler: (_args, w): State & { ports: Port[] } => {
        const main = stock('get').handler({}, forMain(w))
        return { ...w.state, ports: main.ports, slots: { main: main.slots.main ?? w.state.slots.main, scene: w.state.slots.scene } }
      },
    }),
    action({
      name: 'guide', kind: 'query', description: 'Give the text that tells how to draw in a slot: slot "scene" for the 3D language, "main" for the controls. Read it before draw.',
      args: z.object({ slot: SLOT }),
      handler: ({ slot }, w): { guide: string } => (slot === 'scene'
        ? { guide: scene.guide(PORT_IDS) }
        : { guide: `${MAIN_GUIDE}\n\n${stock('guide').handler({}, forMain(w)).guide}` }),
    }),
  ] as const
}

export function drawingActions(stock: StockActions) {
  return [
    action({
      name: 'draw', kind: 'mutation', description: 'Show a drawing in a slot from the whole program text, under a name. For the slot "scene", partial: true streams it.',
      args: z.object({ name: NAME, screen: TEXT, slot: SLOT, partial: PARTIAL }),
      handler: async ({ name, screen, slot, partial }, w): Promise<{ rev: number, validated: boolean }> => {
        if (slot === 'main') return stock('draw').handler({ name, screen }, forMain(w))
        return { ...await changeScene(w, (view) => scene.draw(view, name, screen, partial, PORT_IDS)), validated: !partial }
      },
    }),
    action({
      name: 'edit', kind: 'mutation', description: 'Change a part of the open drawing of a slot: send only the statements that change or are new.',
      args: z.object({ change: TEXT, rev: z.number().int().optional(), slot: SLOT, partial: PARTIAL }),
      handler: async ({ change, rev, slot, partial }, w): Promise<{ rev: number, validated: boolean }> => {
        if (slot === 'main') return stock('edit').handler({ change, rev }, forMain(w))
        return { ...await changeScene(w, (view) => scene.edit(view, change, rev, partial, PORT_IDS)), validated: !partial }
      },
    }),
    action({
      name: 'stop', kind: 'mutation', description: 'Stop the partial drawing of the slot "scene". It keeps the parts that it has.',
      handler: (_args, w): Promise<{ rev: number }> => changeScene(w, scene.stop),
    }),
    action({
      name: 'open', kind: 'mutation', description: 'Show an earlier drawing of a slot again, by its name.',
      args: z.object({ name: NAME, slot: SLOT }),
      handler: ({ name, slot }, w): Promise<{ rev: number }> => (slot === 'scene' ? changeScene(w, (view) => scene.open(view, name)) : stock('open').handler({ name }, forMain(w))),
    }),
    action({
      name: 'drop', kind: 'mutation', description: 'Take a drawing out of a slot, by its name.',
      args: z.object({ name: NAME, slot: SLOT }),
      handler: ({ name, slot }, w): Promise<{ rev: number }> => (slot === 'scene' ? changeScene(w, (view) => scene.drop(view, name)) : stock('drop').handler({ name }, forMain(w))),
    }),
  ] as const
}
