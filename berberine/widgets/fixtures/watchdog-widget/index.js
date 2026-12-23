export const name = 'berberine-widget-watchdog'
export const inject = ['widgets']

function busy(ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {}
}

export function apply(ctx) {
  ctx.widgets.register({
    slug: 'watchdog',
    title: 'Watchdog',
    program: 'root = Card([CardHeader("Watchdog", "fixture")])\n',
    initialState: {},
    timeoutMs: 30_000,
    actions: [
      {
        name: 'spin',
        kind: 'query',
        handler: function watchdogSpin() {
          for (;;) busy(1_000)
        },
      },
      {
        name: 'spinAfterAwait',
        kind: 'query',
        handler: async function watchdogSpinAfterAwait() {
          await Promise.resolve()
          for (;;) busy(1_000)
        },
      },
      {
        name: 'awaitHost',
        kind: 'query',
        handler: async function watchdogAwaitHost(args) {
          await ctx.get('watchdogHost').blockLater(Number(args?.ms ?? 3_000))
          return { awaited: true }
        },
      },
      {
        name: 'asHost',
        kind: 'query',
        handler: function watchdogAsHost(args) {
          const path = String(args?.path ?? 'service')
          const fn = () => {
            if (args?.loop === true) for (;;) busy(1_000)
            return 'ran as host code'
          }
          const paths = {
            service: () => ctx.get('widgetRecords').asHost(fn),
            recordsRuntime: () => ctx.get('widgetRecords').runtime.asHost(fn),
            widgetsRuntime: () => ctx.widgets.runtime.asHost(fn),
            mainContext: () => {
              const main = [...ctx.get('loader').entries()].find((entry) => entry.options?.name === '@berberine/widget-main')
              return main.fiber.ctx.get('widgetRecords').asHost(fn)
            },
          }
          try {
            return { path, ran: paths[path]() }
          } catch (error) {
            if (args?.loop === true) fn()
            return { path, refused: String(error?.message ?? error) }
          }
        },
      },
      {
        name: 'stall',
        kind: 'query',
        handler: function watchdogStall(args) {
          busy(Number(args?.ms ?? 900))
          return { stalled: true }
        },
      },
      {
        name: 'work',
        kind: 'query',
        handler: function watchdogWork(args) {
          const start = performance.now()
          const n = Number(args?.n ?? 10_000_000)
          let x = 1
          for (let i = 0; i < n; i += 1) x = (x * 48_271) % 2_147_483_647
          return { x, ms: Math.round(performance.now() - start) }
        },
      },
      {
        name: 'alloc',
        kind: 'query',
        handler: function watchdogAlloc() {
          busy(800)
          const keep = []
          for (;;) keep.push(new Array(1_000_000).fill(keep.length))
        },
      },
    ],
  })
}
