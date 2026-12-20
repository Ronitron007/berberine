/** A shared palette drives a second widget through the same mutations a page calls. */
export async function subscriptions(host, check) {
  const result = await host.inspector.run(`
    let w
    const fiber = wc.loader.ctx.plugin({ name: 'widgets-check-subscriptions', inject: ['widgets'], apply(ctx) {
      w = ctx.widgets
      const common = { program: 'root = Card([])', initialState: { hue: 0 } }
      const paint = { name: 'paint', kind: 'mutation', handler: ({ value }, w) => w.update(() => ({ hue: value })) }
      ctx.widgets.register({ ...common, slug: 'brand', title: 'Brand', actions: [
        { name: 'palette', kind: 'query', shared: true, handler: (_, w) => w.state.hue }, paint,
      ] })
      ctx.widgets.register({ ...common, slug: 'poster', title: 'Poster',
        subscriptions: [{ source: 'brand', query: 'palette', mutation: 'paint' }], actions: [paint] })
    } })
    await fiber
    try {
      const from = w.cursor()
      await w.call('brand', 'paint', { value: 125 }, { caller: 'page' })
      for (let i = 0; i < 100 && w.get('poster').data?.hue !== 125; i++) await new Promise(resolve => setTimeout(resolve, 20))
      return { hue: w.get('poster').data?.hue, delivered: w.changes(from).changes.some(c =>
        c.slug === 'poster' && c.kind === 'state' && c.action === 'paint' && c.by === 'subscription:brand') }
    } finally {
      await fiber.dispose()
    }`)
  check('a shared query updates a second widget through its local mutation', result?.hue === 125 && result.delivered, JSON.stringify(result))
}
