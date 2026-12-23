export const name = 'berberine-blamehost'
export const inject = ['connection']

export function apply(ctx) {
  ctx.provide('blameHost', {
    explode() { throw new Error('blamehost: the service threw while a widget called it') },
    explodeLater() {
      return new Promise((_resolve, reject) => { setTimeout(function hostReject() { reject(new Error('blamehost: the service promise rejected')) }, 50) })
    },
  })
  const tick = setInterval(() => { ctx.emit('blamehost/tick') }, 100)
  ctx.effect(() => () => { clearInterval(tick) }, 'blamehost tick')
  ctx.connection.fetch.register({
    path: '/api/blamehost/arm',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: () => {
      setTimeout(function hostOnlyThrow() { throw new Error('blamehost: an error with no widget frame') }, 50)
      return Promise.resolve(Response.json({ ok: true }))
    },
  })
}
