import { isCardStatus, matchesQuery, widgetOff } from './grid.ts'

export type GroupId = 'attention' | 'on-screen' | 'minimised' | 'off'

export const GROUPS: readonly { id: GroupId, name: string }[] = [
  { id: 'attention', name: 'Needs attention' },
  { id: 'on-screen', name: 'On screen' },
  { id: 'minimised', name: 'Minimised' },
  { id: 'off', name: 'Off' },
]

export interface GroupRow {
  status: { kind: string }
  turnedOff?: boolean | undefined
  windowData?: { minimised?: boolean | undefined } | undefined
}

export function groupOf(widget: GroupRow): GroupId {
  if (widgetOff(widget)) return 'off'
  if (isCardStatus(widget.status.kind)) return 'attention'
  return widget.windowData?.minimised === true ? 'minimised' : 'on-screen'
}

export interface Group<T> {
  id: GroupId
  name: string
  widgets: T[]
}

export function groupWidgets<T extends GroupRow>(widgets: readonly T[]): Group<T>[] {
  const members = new Map<GroupId, T[]>(GROUPS.map(({ id }) => [id, []]))
  for (const widget of widgets) members.get(groupOf(widget))?.push(widget)
  return GROUPS.flatMap(({ id, name }) => {
    const list = members.get(id) ?? []
    return list.length === 0 ? [] : [{ id, name, widgets: list }]
  })
}

export function groupBatch(id: GroupId): 'open' | 'minimise' | undefined {
  if (id === 'on-screen') return 'minimise'
  return id === 'minimised' ? 'open' : undefined
}

export type PlatePlace = 'only' | 'first' | 'middle' | 'last'

export type ListItem<T> =
  | { kind: 'head', group: Group<T>, closed: boolean }
  | { kind: 'row', widget: T, group: GroupId, place: PlatePlace, visible: boolean }

const placeOf = (index: number, count: number): PlatePlace =>
  count === 1 ? 'only' : index === 0 ? 'first' : index === count - 1 ? 'last' : 'middle'

export function listItems<T extends GroupRow & { slug: string, title?: string | undefined }>(widgets: readonly T[], query: string, offOpen: boolean): ListItem<T>[] {
  const matching = widgets.filter((widget) => matchesQuery(widget, query))
  const items: ListItem<T>[] = []
  for (const group of groupWidgets(matching)) {
    const closed = group.id === 'off' && !offOpen && query.trim() === ''
    items.push({ kind: 'head', group, closed })
    group.widgets.forEach((widget, index) => {
      items.push({ kind: 'row', widget, group: group.id, place: placeOf(index, group.widgets.length), visible: !closed })
    })
  }
  for (const widget of widgets) {
    if (!matching.includes(widget)) items.push({ kind: 'row', widget, group: groupOf(widget), place: 'only', visible: false })
  }
  return items
}
