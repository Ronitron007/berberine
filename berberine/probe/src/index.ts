import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'

export const inject = ['webServer']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/api/probe',
    resource: () => Promise.resolve(Response.json({ ok: true, pid: process.pid })),
  }), 'berberine-probe: GET /api/probe')
}
