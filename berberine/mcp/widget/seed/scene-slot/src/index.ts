import type { WidgetContext } from 'berberine:widget'
import { drawingActions, readActions } from './drawing-actions'
import { inkActions, portActions } from './page-actions'
import { ABOUT, PORTS, startState } from './state'
import { stockActions } from './stock'

const SLUG = 'scene-slot'

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const stock = stockActions(ctx)
  ctx.widgets.register({
    slug: SLUG,
    title: '3D scene',
    about: ABOUT,
    catalog: 'scene-slot@1',
    program: 'root = Card([Scene(s)])\ns = Query("get", {}, {})\n',
    window: { layer: 'normal', width: 560, height: 520, resizable: true, icon: { lucide: 'box' }, color: '#2F6B5E' },
    initialState: startState(ctx.slot.start(PORTS)),
    actions: [...readActions(stock), ...drawingActions(stock), ...inkActions, ...portActions(stock)],
  })
}
