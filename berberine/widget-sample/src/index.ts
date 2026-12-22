/**
 * The sample widget (`widget_mvp.sample`): a counter with the slug `sample`.
 * With the config `tickMs` greater than 0, a timer adds 1 at that interval.
 * @module @berberine/widget-sample
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-timer'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@berberine/widgets'
import { z } from 'zod'

/** The state of the counter. */
export interface SampleState {
  count: number
}

/**
 * The seed program: the count and a button that runs `add` with `{ by: 1 }`. The header of the window shows the title
 * (`window_manager.header`), so the program has no title row.
 */
export const PROGRAM = `root = Card([Stat("Count", s.count), Button("Add 1", Action([@Run(add), @Run(s)]))])
s = Query("get", {}, {count: 0})
add = Mutation("add", {by: 1})
`

export const name = 'berberine-widget-sample'
export const inject = ['widgets', 'timer']

export interface Config {
  /** The interval of the timer in ms. 0 turns the timer off. */
  tickMs: number
}

export const Config: Schema<Config> = Schema.object({
  tickMs: Schema.natural().default(0),
})

/**
 * The slugs that this built-in bundle registers. The widget runtime reads them to reserve them, also while the row
 * is off (`widget.builtin_slugs`).
 */
export const widgetSlugs = ['sample'] as const

export function apply(ctx: Context, config: Config): void {
  ctx.widgets.register({
    slug: widgetSlugs[0],
    title: 'Sample',
    about: 'A counter that shows one number. Use it to try berberine or to test a call: it has no other purpose.',
    program: PROGRAM,
    // window_manager.pill: the chip of the minimised window shows the count.
    window: { chip: 'count' },
    initialState: { count: 0 } satisfies SampleState,
    actions: [
      { name: 'get', kind: 'query', description: 'Give the count.', handler: (_args, w) => w.state },
      {
        name: 'add',
        kind: 'mutation',
        description: 'Add the number by to the count. A negative number makes the count smaller.',
        args: z.object({ by: z.number() }),
        handler: ({ by }, w) => w.update((state) => ({ count: state.count + by })),
      },
    ],
  })

  if (config.tickMs > 0) {
    ctx.interval(() => {
      // A timer callback does not contain a rejection, so catch it here.
      ctx.widgets.update<SampleState>('sample', (state) => ({ count: state.count + 1 }), { by: 'timer' })
        .catch((error: unknown) => { ctx.logger.warn('widget-sample: the timer did not add 1', error) })
    }, config.tickMs)
  }
}
