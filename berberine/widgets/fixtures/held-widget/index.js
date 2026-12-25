export const name = 'berberine-agent-held'
export const inject = ['widgets']

export function apply(ctx) {
  ctx.widgets.register({
    slug: 'held',
    title: 'Held',
    program: 'root = Card([])',
    initialState: { ticks: 0 },
    actions: [{ name: 'get', kind: 'query', handler: (_args, w) => w.state }],
  })
  const timer = setInterval(() => { void ctx.widgets.update('held', (state) => ({ ticks: state.ticks + 1 })) }, 200)
  ctx.effect(() => () => clearInterval(timer), 'the timer of the held widget')
}
