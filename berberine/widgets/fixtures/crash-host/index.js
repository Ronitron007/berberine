import { writeFileSync } from 'node:fs'

export const name = 'berberine-crashhost'
export const inject = ['connection']

export function apply(ctx) {
  const disposers = {
    marker: (marker) => () => { writeFileSync(marker, 'disposed') },
    'async-hang': () => () => new Promise(() => {}),
    'sync-loop': () => () => { for (;;) {} },
    none: () => () => {},
  }
  ctx.connection.fetch.register({
    path: '/api/crashhost/arm',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const { mode, marker } = await request.json().catch(() => ({}))
      const disposer = disposers[mode]
      if (disposer === undefined) return Response.json({ ok: false, error: `no mode ${String(mode)}` }, { status: 400 })
      ctx.effect(() => disposer(marker), `crashhost: ${String(mode)}`)
      setTimeout(function hostThrow() { throw new Error(`crashhost: an uncaught error in host code (${String(mode)})`) }, 50)
      return Response.json({ ok: true, mode })
    },
  })
}
