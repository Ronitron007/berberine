import * as scene from './scene'
import { changeScene, type Dropped, type Scope, type State } from './state'
import { forMain, type StockActions } from './stock'

function lastOut({ slots, inks }: State, slot: Dropped['slot'], name: string): Dropped | undefined {
  const { rev } = slots.scene
  const at = slots[slot].drawings.findIndex((one) => one.name === name)
  if (slot === 'scene') {
    const drawing = slots.scene.drawings[at]
    return drawing && { rev, slot, at, drawing, strokes: inks[name] ?? [] }
  }
  const drawing = slots.main.drawings[at]
  return drawing && { rev, slot, at, drawing }
}

export function refuseRemoved({ dropped, slots }: State, name: string): void {
  if (slots.scene.drawings.some((one) => one.name === name)) return
  if (dropped?.slot !== 'scene' || dropped.drawing.name !== name || dropped.drawing.phase === 'done') return
  throw new Error(`the user removed the drawing "${name}" before it was complete. Nothing changed. Send no more partial text for it. If the user asks for it again, send the whole text with no partial.`)
}

export async function takeOut(w: Scope, stock: StockActions, slot: Dropped['slot'], name: string): Promise<{ rev: number }> {
  const dropped = lastOut(w.state, slot, name)
  const answer = slot === 'scene' ? await changeScene(w, (view) => scene.drop(view, name)) : await stock('drop').handler({ name }, forMain(w))
  if (dropped === undefined) return answer
  await w.update((state) => {
    const { [name]: _strokes, ...others } = state.inks
    return { ...state, dropped: { ...dropped, rev: state.slots.scene.rev }, inks: slot === 'scene' ? others : state.inks }
  })
  return answer
}

export async function putBack(w: Scope): Promise<{ name: string }> {
  const { dropped } = w.state
  if (dropped === undefined) throw new Error('no drawing was taken out. Nothing changed.')
  const { slot, at, drawing: { name } } = dropped
  if (w.state.slots[slot].drawings.some((one) => one.name === name)) throw new Error(`there is a new drawing "${name}" now, so the old one cannot come back. Nothing changed.`)
  await w.update(({ dropped: _dropped, ...state }) => {
    if (dropped.slot === 'scene') return { ...state, inks: { ...state.inks, [name]: dropped.strokes }, slots: { ...state.slots, scene: scene.putBack(state.slots.scene, dropped.drawing, at) } }
    const { main } = state.slots
    return { ...state, slots: { ...state.slots, main: { ...main, drawings: main.drawings.toSpliced(at, 0, dropped.drawing), open: name, rev: main.rev + 1 } } }
  })
  return { name }
}
