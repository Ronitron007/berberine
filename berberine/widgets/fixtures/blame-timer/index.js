export const name = 'berberine-widget-blame-timer'
export const inject = ['widgets', 'timer']

const THROW = true

export function apply(ctx) {
  ctx.widgets.register({
    slug: 'blame-timer',
    title: 'Blame timer',
    program: 'root = Card([CardHeader("Blame timer", "alive")])\n',
    initialState: { alive: true },
    actions: [{ name: 'get', kind: 'query', handler: (_args, w) => w.state }],
  })
  if (THROW) ctx.timeout(function blameTimerThrow() { throw new Error('blame-timer: the timer threw') }, 1000)
}
