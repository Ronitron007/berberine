/**
 * The groups of the Widgets tab (`main_widget.widgets.list`). Each widget is in one group, and the group gives its
 * status: the row has no badge. The rules are pure, so vitest runs them with no page (`tests/groups.spec.mjs`).
 * @module @berberine/shell/main-widget/groups
 */
import { isCardStatus, matchesQuery, widgetOff } from './grid.ts'

/** The id of a group, in the order of the tab. */
export type GroupId = 'attention' | 'on-screen' | 'in-dock' | 'hidden' | 'off'

/** The groups in the order of the tab, each with the name on its line. */
export const GROUPS: readonly { id: GroupId, name: string }[] = [
  { id: 'attention', name: 'Needs attention' },
  { id: 'on-screen', name: 'On screen' },
  { id: 'in-dock', name: 'In dock' },
  { id: 'hidden', name: 'Hidden' },
  { id: 'off', name: 'Off' },
]

/** The fields of a row that the group reads. */
export interface GroupRow {
  status: { kind: string }
  turnedOff?: boolean | undefined
  window?: string | undefined
  windowData?: { minimised?: boolean | undefined } | undefined
}

/**
 * The group of one widget. A widget that the operator turned off is Off, also in safe mode: Reload can not help it. A
 * failed widget and a widget that safe mode keeps off need attention. A shown window is On screen, or In dock while it
 * is minimised. Each other widget is Hidden.
 */
export function groupOf(widget: GroupRow): GroupId {
  if (widgetOff(widget)) return 'off'
  if (isCardStatus(widget.status.kind)) return 'attention'
  if (widget.window === 'shown') return widget.windowData?.minimised === true ? 'in-dock' : 'on-screen'
  return 'hidden'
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

/**
 * The batch control on the line of a group: Hide all on On screen, Show all on In dock and on Hidden. Show all of
 * Hidden keeps a minimised window in the dock (`dock.eye.rules`). Show all of In dock puts each window on screen.
 */
export function groupBatch(id: GroupId): { action: 'show' | 'hide', keepMinimised: boolean } | undefined {
  if (id === 'on-screen') return { action: 'hide', keepMinimised: false }
  if (id === 'in-dock') return { action: 'show', keepMinimised: false }
  if (id === 'hidden') return { action: 'show', keepMinimised: true }
  return undefined
}

/**
 * The main job of a click on the body of a row. In dock or Hidden: `show`, as Show does. On screen: `front`, the window
 * comes to the front with focus. Needs attention: `details`. Off: none.
 */
export function rowJob(widget: GroupRow): 'show' | 'front' | 'details' | undefined {
  const group = groupOf(widget)
  if (group === 'off') return undefined
  if (group === 'attention') return 'details'
  return group === 'on-screen' ? 'front' : 'show'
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
