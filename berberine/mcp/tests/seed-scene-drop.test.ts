import { expect, it } from 'vitest'
import { putBack, refuseRemoved, takeOut } from '../widget/seed/scene-slot/src/drop.ts'
import { draw, EMPTY } from '../widget/seed/scene-slot/src/scene.ts'
import type { Scope, State } from '../widget/seed/scene-slot/src/state.ts'
import type { StockActions } from '../widget/seed/scene-slot/src/stock.ts'

const text = 'root = Stack([Text("Hi")])'
const stroke = { id: 'one', points: [0, 0, 1, 1] }

function widget() {
  const drawn = ['Table', 'Bridge', 'Lamp'].reduce((view, name) => draw(view, name, text, false, []), EMPTY)
  const w = {
    state: { values: {}, valuesRev: 0, inks: { Bridge: [stroke], Lamp: [stroke] }, slots: { main: { drawings: [], open: '', rev: 0, seen: { rev: 0, errors: [] } }, scene: drawn } } as State,
    update: async (change: (state: State) => State) => (w.state = change(w.state)),
  }
  return w as typeof w & Scope
}
const stock: StockActions = () => { throw new Error('the slot main is not used here') }
const names = (w: Scope) => w.state.slots.scene.drawings.map((one) => one.name)

it('takes a drawing out with its strokes, and puts both back in the old place', async () => {
  const w = widget()
  await takeOut(w, stock, 'scene', 'Bridge')
  expect(names(w)).toEqual(['Table', 'Lamp'])
  expect(w.state.inks).toEqual({ Lamp: [stroke] })
  expect(await putBack(w)).toEqual({ name: 'Bridge' })
  expect(names(w)).toEqual(['Table', 'Bridge', 'Lamp'])
  expect(w.state.inks).toEqual({ Bridge: [stroke], Lamp: [stroke] })
  expect(w.state.dropped).toBeUndefined()
  await expect(putBack(w)).rejects.toThrow(/no drawing was taken out/)
})

it('does not replace a new drawing that took the name', async () => {
  const w = widget()
  await takeOut(w, stock, 'scene', 'Bridge')
  await w.update((state) => ({ ...state, slots: { ...state.slots, scene: draw(state.slots.scene, 'Bridge', text, false, []) } }))
  await expect(putBack(w)).rejects.toThrow(/there is a new drawing "Bridge"/)
  expect(names(w)).toEqual(['Table', 'Lamp', 'Bridge'])
})

it('keeps a drawing away that the user removed while it streamed', async () => {
  const w = widget()
  await w.update((state) => ({ ...state, slots: { ...state.slots, scene: draw(state.slots.scene, 'Car', 'root = Stack([', true, []) } }))
  await takeOut(w, stock, 'scene', 'Car')
  expect(() => { refuseRemoved(w.state, 'Car') }).toThrow(/user removed the drawing "Car"/)
  expect(() => { refuseRemoved(w.state, 'Boat') }).not.toThrow()
  await w.update((state) => ({ ...state, slots: { ...state.slots, scene: draw(state.slots.scene, 'Car', text, false, []) } }))
  expect(() => { refuseRemoved(w.state, 'Car') }).not.toThrow()
  await takeOut(w, stock, 'scene', 'Lamp')
  expect(() => { refuseRemoved(w.state, 'Lamp') }).not.toThrow()
})
