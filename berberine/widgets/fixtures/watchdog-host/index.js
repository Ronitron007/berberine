export const name = 'berberine-watchdoghost'
export const inject = ['connection']

const yieldLoop = () => new Promise((resolve) => { setImmediate(resolve) })

function busy(ms) {
  const end = performance.now() + ms
  while (performance.now() < end) {}
}

export function apply(ctx) {
  ctx.provide('watchdogHost', {
    blockLater(ms) {
      return new Promise((resolve) => { setTimeout(function hostBlock() { busy(ms); resolve() }, 0) })
    },
  })
  let text = ''
  ctx.connection.fetch.register({
    path: '/api/watchdoghost/prepare',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const { mb = 150 } = await request.json().catch(() => ({}))
      const item = { id: 0, name: 'x'.repeat(40), tags: ['a', 'b', 'c'], n: 1.5, ok: true }
      const parts = []
      let size = 0
      for (let id = 0; size < mb * 1024 * 1024; id += 1) {
        const part = JSON.stringify({ ...item, id })
        parts.push(part)
        size += part.length + 1
        if (id % 20_000 === 0) await yieldLoop()
      }
      text = `[${parts.join(',')}]`
      return Response.json({ ok: true, mb: text.length / 1024 / 1024 })
    },
  })
  ctx.connection.fetch.register({
    path: '/api/watchdoghost/parse',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: () => {
      const start = performance.now()
      const value = JSON.parse(text)
      const parseMs = Math.round(performance.now() - start)
      return Promise.resolve(Response.json({ ok: true, items: value.length, mb: text.length / 1024 / 1024, parseMs }))
    },
  })
  ctx.connection.fetch.register({
    path: '/api/watchdoghost/block',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      const { ms = 1_000 } = await request.json().catch(() => ({}))
      busy(ms)
      return Response.json({ ok: true, ms })
    },
  })
  ctx.connection.fetch.register({
    path: '/api/watchdoghost/innocent',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async () => {
      await ctx.get('widgets').call('watchdog', 'stall', { ms: 800 }, { caller: 'host' })
      process.abort()
      return Response.json({ ok: true })
    },
  })
}
