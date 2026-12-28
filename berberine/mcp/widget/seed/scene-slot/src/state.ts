import type { Port, SlotState, SlotView, Values, WidgetAction, WidgetScope } from 'berberine:widget'
import { z } from 'zod'
import * as scene from './scene'

export const ABOUT = 'A 3D scene that an agent draws and streams in the slot "scene", with controls for it in the slot "main". Use it to show an object or how a thing works. Read it with get.'
export const PORTS: Port[] = [
  { id: 'explode', kind: 'number', label: 'Pull apart', min: 0, max: 1, step: 0.01, start: 0, hint: 'For options.explode of a Group. 0 is together, 1 is apart.' },
  { id: 'spin', kind: 'number', label: 'Turn', min: 0, max: 5, step: 0.1, start: 0, hint: 'For options.spin of a Figure: turns in 10 seconds.' },
]
export const PORT_IDS = PORTS.map((port) => port.id)

interface Stroke { id: string, points: number[] }

export type Dropped = { rev: number } & (
  | { slot: 'scene', at: number, drawing: scene.SceneDrawing, strokes: Stroke[] }
  | { slot: 'main', at: number, drawing: SlotView['drawings'][number] }
)

export interface State {
  inks: Record<string, Stroke[]>
  values: Values
  valuesRev: number
  readings?: Record<string, string>
  dropped?: Dropped
  slots: { main: SlotState['slots'][string], scene: scene.SceneView }
}

export type Scope = WidgetScope<State>

export const NAME = z.string().min(1).max(40)
export const TEXT = z.string().min(1).max(40_000)
export const SLOT = z.enum(['main', 'scene']).default('main').describe('the id of the slot. Without it, "main"')
export const PARTIAL = z.boolean().default(false).describe('only for the slot "scene": true when more text follows')

export const action = <const N extends string, A, R>(one: WidgetAction<State, A, R> & { name: N }) => one

export function startState(start: SlotState): State {
  const main = start.slots.main ?? { drawings: [], open: '', rev: 1, seen: { rev: 0, errors: [] } }
  return { ...start, inks: {}, slots: { main, scene: scene.EMPTY } }
}

export async function changeScene(w: Scope, fn: (view: scene.SceneView) => scene.SceneView): Promise<{ rev: number }> {
  const next = await w.update((state) => ({ ...state, slots: { ...state.slots, scene: fn(state.slots.scene) } }))
  return { rev: next.slots.scene.rev }
}
