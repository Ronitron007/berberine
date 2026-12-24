export const name = 'berberine-widget-throwfirst'
export const inject = ['widgets']

export function apply(ctx) {
  if (process.env.BERBERINE_THROWFIRST === 'ok') {
    let loop = false
    ctx.effect(() => () => {
      if (!loop) return
      for (;;) {}
    }, 'throwfirst: the disposer')
    ctx.widgets.register({
      slug: 'throwfirst',
      title: 'Throw first',
      program: 'root = Card([CardHeader("Throw first", "fixture")])\n',
      initialState: {},
      actions: [
        { name: 'ping', kind: 'query', handler: () => ({ ok: true }) },
        { name: 'armDisposeLoop', kind: 'query', handler: () => { loop = true; return { armed: true } } },
      ],
    })
    return
  }
  if (process.env.BERBERINE_THROWFIRST === 'async') {
    setTimeout(function widgetTimer() { throw new Error('throwfirst: a timer threw before the widget registered') }, 50)
    return
  }
  throw new Error('throwfirst: the plugin body threw before it registered')
}
