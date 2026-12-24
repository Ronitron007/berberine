import type { SlotState, WidgetContext, WidgetScope } from 'berberine:widget'
import { ABOUT } from './about'
import { cardActions } from './card-actions'
import { dayActions, SYNC } from './day-actions'
import { noteActions } from './note-actions'
import { planActions } from './plan-actions'
import { createDay, PORTS, SLUG, today, type State } from './state'

const FIRST_CHECK_MS = 500
const CHECK_MS = 30_000

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

function refuseIdleAnswers(screen: string): void {
  const idle = [...screen.matchAll(/(\w+)\s*=\s*Mutation\(/g)].flatMap((match) => match[1] ?? []).filter((id) => !new RegExp(`@Run\\(\\s*${id}\\s*\\)`).test(screen))
  const [first] = idle
  if (first !== undefined) throw new Error(`Nothing runs ${idle.join(', ')}. Write Button("Yes", Action([@Run(${first})])).`)
}

function slotActions(ctx: WidgetContext) {
  return ctx.slot.actions(PORTS, ABOUT).filter((one) => one.name !== 'get').map((one) => (one.name === 'draw'
    ? {
        ...one,
        handler: (args: { name: string, screen: string }, w: WidgetScope<SlotState>) => {
          refuseIdleAnswers(args.screen)
          return one.handler(args, w)
        },
      }
    : one))
}

export function apply(ctx: WidgetContext): void {
  const day = createDay(ctx)
  ctx.widgets.register({
    slug: SLUG,
    title: 'Morning',
    about: 'Your day as a ruler: one thing to do now, what comes next, and your own notes. Use it to plan the day, answer the notes and review how the day went.',
    catalog: 'morning@1',
    program: 'root = Morning(s)\ns = Query("get", {}, null)',
    window: { layer: 'normal', width: 420, height: 610, resizable: true, icon: { lucide: 'sunrise' }, color: '#E39149' },
    initialState: day.initial,
    subscriptions: [{ source: SYNC, query: 'brief', mutation: 'sync' }],
    actions: [...dayActions(day), ...planActions(day), ...cardActions(day), ...noteActions(day), ...slotActions(ctx)],
  })

  let checked = ''
  function roll(): void {
    const now = today()
    if (now === checked) return
    ctx.widgets.update<State>(SLUG, (state) => day.prepare(state, now)).then(
      () => { checked = now },
      (error: unknown) => { ctx.logger.warn('widget-morning: the new day did not start', error) },
    )
  }
  ctx.timeout(roll, FIRST_CHECK_MS)
  ctx.interval(roll, CHECK_MS)
}
