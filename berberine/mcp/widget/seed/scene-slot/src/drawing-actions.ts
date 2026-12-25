import type { Port } from 'berberine:widget'
import { z } from 'zod'
import * as scene from './scene'
import { putBack, refuseRemoved, takeOut } from './drop'
import { action, changeScene, NAME, PARTIAL, PORT_IDS, SLOT, TEXT, type Scope, type State } from './state'
import { forMain, type StockActions } from './stock'

const MAIN_GUIDE = 'This widget has two slots. The 3D scene is the slot "scene": call guide again with slot: "scene" for its language. The text below is for the slot "main", with the controls. The window hides the control of a port that the open 3D drawing does not read, and hidden in the answer of draw and edit names it.'

type Listed = Omit<State, 'slots' | 'dropped'> & { ports: Port[], dropped?: { slot: 'main' | 'scene', name: string, rev: number }, slots: { main: State['slots']['main'], scene: scene.ListedView } }

interface Drawn { rev: number, validated: boolean, hidden: string[] }

function drawn(state: State, answer: { rev: number, validated: boolean }): Drawn {
  const { main, scene: view } = state.slots
  const controls = main.drawings.find((one) => one.name === main.open)?.text ?? ''
  return { ...answer, hidden: scene.hiddenControls(controls, view, PORT_IDS) }
}

async function newControls(w: Scope, answer: { rev: number, validated: boolean }): Promise<{ rev: number, validated: boolean }> {
  const { open, drawings } = w.state.slots.scene
  if (drawings.some((one) => one.name === open && one.bare === true)) await changeScene(w, (view) => scene.showControls(view, open, true))
  return answer
}

export function readActions(stock: StockActions) {
  return [
    action({
      name: 'get', kind: 'query', description: 'Give the ports, the value of each port, and the two slots with their drawings and revs. In the slot "scene", only the open drawing has its text. For the text of another one, send its name.',
      args: z.object({ name: NAME.optional().describe('a drawing of the slot "scene", to get its text too') }),
      handler: ({ name }, w): Listed => {
        const { dropped, ...state } = w.state
        const main = stock('get').handler({}, forMain(w))
        return {
          ...state, ports: main.ports,
          ...(dropped === undefined ? {} : { dropped: { slot: dropped.slot, name: dropped.drawing.name, rev: dropped.rev } }),
          slots: { main: main.slots.main ?? state.slots.main, scene: scene.listed(state.slots.scene, name) },
        }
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
      name: 'draw', kind: 'mutation', description: 'Show a drawing in a slot from the whole program text, under a name. For the slot "scene", partial: true streams it. shown says if the window has drawn it, with the errors that the page found. When it is false, why gives the reason. hidden names each port whose control the window hides, because the open 3D drawing does not read it.',
      args: z.object({ name: NAME, screen: TEXT, slot: SLOT, partial: PARTIAL }),
      handler: async ({ name, screen, slot, partial }, w): Promise<Drawn> => {
        if (partial && slot === 'scene') refuseRemoved(w.state, name)
        const answer = slot === 'main'
          ? await newControls(w, await stock('draw').handler({ name, screen }, forMain(w)))
          : { ...await changeScene(w, (view) => scene.draw(view, name, screen, partial, PORT_IDS)), validated: !partial }
        return drawn(w.state, answer)
      },
    }),
    action({
      name: 'edit', kind: 'mutation', description: 'Change a part of a drawing of a slot: send only the statements that change or are new. Send its name, and as rev the rev of your last draw or edit in that slot. With no name, it changes the open drawing.',
      args: z.object({ change: TEXT, rev: z.number().int().optional(), name: NAME.optional(), slot: SLOT, partial: PARTIAL }),
      handler: async ({ change, rev, name, slot, partial }, w): Promise<Drawn> => {
        const answer = slot === 'main'
          ? await newControls(w, await stock('edit').handler({ change, rev, name }, forMain(w)))
          : { ...await changeScene(w, (view) => scene.edit(view, { change, rev, name, partial }, PORT_IDS)), validated: !partial }
        return drawn(w.state, answer)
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
      name: 'drop', kind: 'mutation', description: 'Take a drawing out of a slot, by its name. Do this only when the user asks. restore puts the last one back.',
      args: z.object({ name: NAME, slot: SLOT }),
      handler: ({ name, slot }, w): Promise<{ rev: number }> => takeOut(w, stock, slot, name),
    }),
    action({
      name: 'restore', kind: 'mutation', description: 'Put back the drawing that was taken out last, in its old place.',
      handler: (_args, w): Promise<{ name: string }> => putBack(w),
    }),
    action({
      name: 'controls', kind: 'mutation', description: 'Hide or show all controls while a drawing of the slot "scene" is open. The user has a button for it. A new drawing shows its controls, and a draw or edit of the slot "main" shows them again.',
      args: z.object({ name: NAME, shown: z.boolean() }),
      handler: ({ name, shown }, w): Promise<{ rev: number }> => changeScene(w, (view) => scene.showControls(view, name, shown)),
    }),
  ] as const
}
