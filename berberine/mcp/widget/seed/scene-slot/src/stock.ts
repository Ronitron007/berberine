import type { SlotActions, SlotState, WidgetContext, WidgetScope } from 'berberine:widget'
import { ABOUT, PORTS, type Scope, type State } from './state'

const onlyMain = (state: State): SlotState => ({ ...state, slots: { main: state.slots.main } })

export function forMain(w: Scope): WidgetScope<SlotState> {
  return {
    signal: w.signal,
    attention: () => { w.attention() },
    get state() { return onlyMain(w.state) },
    update: async (fn) => onlyMain(await w.update((state) => {
      const next = fn(onlyMain(state))
      return { ...next, inks: state.inks, slots: { main: next.slots.main ?? state.slots.main, scene: state.slots.scene } }
    })),
  }
}

type Stock = SlotActions[number]
type Named<N extends string, A extends Stock = Stock> = A extends Stock ? N extends A['name'] ? A : never : never

export function stockActions(ctx: WidgetContext) {
  const all: readonly Stock[] = ctx.slot.actions(PORTS, ABOUT)
  return <const N extends Stock['name']>(name: N): Named<N> => {
    const found = all.find((one): one is Named<N> => one.name === name)
    if (found === undefined) throw new Error(`ctx.slot has no action ${name}`)
    return found
  }
}

export type StockActions = ReturnType<typeof stockActions>
