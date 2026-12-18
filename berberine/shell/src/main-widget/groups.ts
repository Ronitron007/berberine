/**
 * The groups of the Widgets tab (`main_widget.widgets.list`). Each widget is in one group, and the group gives its
 * status: the row has no badge. The rules are pure, so vitest runs them with no page (`tests/groups.spec.mjs`).
 * @module @berberine/shell/main-widget/groups
 */
import { isCardStatus, matchesQuery, widgetOff } from './grid.ts'

/** The id of a group, in the order of the tab. */
export type GroupId = 'attention' | 'on-screen' | 'minimised' | 'off'

/** The groups in the order of the tab, each with the name on its line. */
export const GROUPS: readonly { id: GroupId, name: string }[] = [
  { id: 'attention', name: 'Needs attention' },
  { id: 'on-screen', name: 'On screen' },
  { id: 'minimised', name: 'Minimised' },
  { id: 'off', name: 'Off' },
]

/** The fields of a row that the group reads. */
export interface GroupRow {
  status: { kind: string }
  turnedOff?: boolean | undefined
  windowData?: { minimised?: boolean | undefined } | undefined
}

/**
 * The group of one widget. A widget that the operator turned off is Off, also in safe mode: Reload can not help it. A
 * failed widget and a widget that safe mode keeps off need attention. Each other widget is On screen or Minimised
 * (`window_manager.one_state`).
 */
export function groupOf(widget: GroupRow): GroupId {
  if (widgetOff(widget)) return 'off'
  if (isCardStatus(widget.status.kind)) return 'attention'
  return widget.windowData?.minimised === true ? 'minimised' : 'on-screen'
}

/** One group of the tab and its widgets, in the order of the host. */
export interface Group<T> {
  id: GroupId
  name: string
  widgets: T[]
}

/** The groups of `widgets` in the order of the tab, with no empty group. */
export function groupWidgets<T extends GroupRow>(widgets: readonly T[]): Group<T>[] {
  const members = new Map<GroupId, T[]>(GROUPS.map(({ id }) => [id, []]))
  for (const widget of widgets) members.get(groupOf(widget))?.push(widget)
  return GROUPS.flatMap(({ id, name }) => {
    const list = members.get(id) ?? []
    return list.length === 0 ? [] : [{ id, name, widgets: list }]
  })
}

/** The batch control on the line of a group: Minimise all on On screen, and Open all on Minimised. */
export function groupBatch(id: GroupId): 'open' | 'minimise' | undefined {
  if (id === 'on-screen') return 'minimise'
  return id === 'minimised' ? 'open' : undefined
}

/**
 * The main job of a click on the body of a row. Minimised: `open`, as Open does. On screen: `front`, the window
 * comes to the front with focus. Needs attention: `details`. Off: none.
 */
export function rowJob(widget: GroupRow): 'open' | 'front' | 'details' | undefined {
  const group = groupOf(widget)
  if (group === 'off') return undefined
  if (group === 'attention') return 'details'
  return group === 'on-screen' ? 'front' : 'open'
}

/** The place of a row on the plate of its group: the plate rounds the first and the last row. */
export type PlatePlace = 'only' | 'first' | 'middle' | 'last'

/**
 * One item of the list: the line of a group, or the row of one widget. A row of a widget that the filter hides, or of
 * the closed group Off, has `visible` false. Each widget has one row item, so the page keeps one face for each widget
 * while it moves between the groups.
 */
export type ListItem<T> =
  | { kind: 'head', group: Group<T>, closed: boolean }
  | { kind: 'row', widget: T, group: GroupId, place: PlatePlace, visible: boolean }

const placeOf = (index: number, count: number): PlatePlace =>
  count === 1 ? 'only' : index === 0 ? 'first' : index === count - 1 ? 'last' : 'middle'

/**
 * The items of the list: for each group that has a widget that matches `query`, its line and its rows. The group Off is
 * closed unless `offOpen`, or a query is typed. The rows that the query hides come last, not visible.
 */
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
