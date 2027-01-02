import type { Drawing, SlotState } from 'berberine:widget'
import type { Core } from './order'
import type { Question } from './questions'

export interface Tab { drawing: Drawing, ask?: Question }
type Board = SlotState & { asks: Record<string, Question> }

export const drawingsOf = (state: SlotState): Drawing[] => state.slots.main?.drawings ?? []
const names = (drawing: Drawing, id: string) => drawing.text.includes(JSON.stringify(id))

export function cardOf({ asks }: Board, core: Core, drawing: Drawing): string | undefined {
  const ask = asks[drawing.name]
  if (ask === undefined) return core.ideas.find((idea) => names(drawing, idea.id))?.id
  return ask.about ?? ask.answers.find((one) => one.does !== undefined)?.does?.id
}

export function tabsOfGone({ asks, ...state }: Board, before: Core, after: Core): string[] {
  const gone = before.ideas.map((idea) => idea.id).filter((id) => !after.ideas.some((idea) => idea.id === id))
  return drawingsOf(state).filter((drawing) => {
    const ask = asks[drawing.name]
    return gone.some((id) => (ask === undefined ? names(drawing, id) : ask.about === id || ask.answers.some((one) => one.does?.id === id)))
  }).map((drawing) => drawing.name)
}

export function putAway<S extends Board>(state: S, wanted: string[]): { state: S, tabs: Tab[] } {
  const { main } = state.slots
  const away = drawingsOf(state).filter((drawing) => wanted.includes(drawing.name))
  if (main === undefined || away.length === 0) return { state, tabs: [] }
  const drawings = main.drawings.filter((drawing) => !away.includes(drawing))
  const open = wanted.includes(main.open) ? drawings.at(-1)?.name ?? '' : main.open
  const tabs = away.map((drawing): Tab => {
    const ask = state.asks[drawing.name]
    return ask === undefined ? { drawing } : { drawing, ask }
  })
  const asks = Object.fromEntries(Object.entries(state.asks).filter(([name]) => !wanted.includes(name)))
  return { state: { ...state, asks, slots: { ...state.slots, main: { ...main, drawings, open, rev: main.rev + 1 } } }, tabs }
}

export function bringBack<S extends Board>(state: S, tabs: Tab[]): S {
  const { main } = state.slots
  const [first] = tabs
  if (main === undefined || first === undefined) return state
  const back = tabs.map((tab) => tab.drawing.name)
  const drawings = [...main.drawings.filter((drawing) => !back.includes(drawing.name)), ...tabs.map((tab) => tab.drawing)]
  const asks = Object.fromEntries(tabs.flatMap(({ drawing, ask }) => (ask === undefined ? [] : [[drawing.name, ask]])))
  return { ...state, asks: { ...state.asks, ...asks }, slots: { ...state.slots, main: { ...main, drawings, open: first.drawing.name, rev: main.rev + 1 } } }
}
