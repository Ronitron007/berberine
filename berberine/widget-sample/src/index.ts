import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-timer'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@berberine/widgets'
import { z } from 'zod'

export interface SampleState {
  count: number
}

export const PROGRAM = `root = Card([Stat("Count", s.count), Button("Add 1", Action([@Run(add), @Run(s)]))])
s = Query("get", {}, {count: 0})
add = Mutation("add", {by: 1})
`

export const name = 'berberine-widget-sample'
export const inject = ['widgets', 'timer']

export interface Config {
  tickMs: number
}

export const Config: Schema<Config> = Schema.object({
  tickMs: Schema.natural().default(0),
})

export const widgetSlugs = ['sample'] as const

export function apply(ctx: Context, config: Config): void {
  ctx.widgets.register({
    slug: widgetSlugs[0],
    title: 'Sample',
    about: 'A counter that shows one number. Use it to try berberine or to test a call: it has no other purpose.',
    program: PROGRAM,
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
      ctx.widgets.update<SampleState>('sample', (state) => ({ count: state.count + 1 }), { by: 'timer' })
        .catch((error: unknown) => { ctx.logger.warn('widget-sample: the timer did not add 1', error) })
    }, config.tickMs)
  }
}
