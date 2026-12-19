/**
 * Opt-in demo widget: list recent Gmail messages through `ctx.dataProviders`.
 * The row is disabled by default (`cordis.patch.yml`). Enable it only for live BYOK testing.
 * @module @berberine/widget-composio-gmail-demo
 */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type { GrantStatusView, ReadResult } from '@berberine/data-providers'
import type { WidgetScope } from '@berberine/widgets'
import { z } from 'zod'

export interface DemoState {
  status: string
  error?: string
  messages: { id: string, subject: string, from: string, date: string, snippet: string }[]
}

export const PROGRAM = `root = Card([
  Stat("Status", s.status),
  Button("Connect", Action([@Run(connect), @Run(s)])),
  Button("Refresh", Action([@Run(refresh), @Run(s)])),
  Button("Revoke", Action([@Run(revoke), @Run(s)])),
  List("Messages", s.messages, item = Row([Text(item.subject), Text(item.from), Text(item.snippet)]))
])
s = Query("get", {}, {status: "not_granted", messages: []})
connect = Mutation("connect", {})
refresh = Mutation("refresh", {})
revoke = Mutation("revoke", {})
`

export const name = 'berberine-widget-composio-gmail-demo'
export const inject = ['widgets']

export interface Config {}
export const Config: Schema<Config> = Schema.object({})

export const widgetSlugs = ['composio-gmail-demo'] as const

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: string }).code) : 'error'
  return `${code}: ${message}`
}

function withError(state: DemoState, error: string): DemoState {
  return { ...state, error }
}

type Scope = WidgetScope<DemoState>

/** spike data_identity: `w.data` is bound to this widget by the runtime; the widget never names itself. */
function dataOf(w: Scope): NonNullable<Scope['data']> {
  if (w.data === undefined) throw Object.assign(new Error('no data broker runs'), { code: 'unavailable' })
  return w.data
}

async function connect(_args: Record<string, never>, w: Scope) {
  try {
    const status = await dataOf(w).requestGrant(['gmail.messages.list']) as GrantStatusView
    return w.update((state) => ({ ...state, status: status.status, ...(status.lastError === undefined ? {} : { error: status.lastError }) }))
  } catch (error) {
    return w.update((state) => ({ ...withError(state, errorText(error)), status: 'not_granted' }))
  }
}

async function refresh(_args: Record<string, never>, w: Scope) {
  try {
    const result = await dataOf(w).read('gmail.messages.list', { maxResults: 10 }) as ReadResult
    const status = await dataOf(w).status() as GrantStatusView
    const messages = result.messages.map(m => ({ id: m.id, subject: m.subject, from: m.from, date: m.date, snippet: m.snippet }))
    return w.update(() => ({ status: status.status, messages }))
  } catch (error) {
    return w.update((state) => withError(state, errorText(error)))
  }
}

async function revoke(_args: Record<string, never>, w: Scope) {
  const status = await dataOf(w).revokeGrant() as GrantStatusView
  return w.update(() => ({ status: status.status, messages: [], ...(status.lastError === undefined ? {} : { error: status.lastError }) }))
}

export function apply(ctx: Context): void {
  ctx.widgets.register({
    slug: widgetSlugs[0],
    title: 'Gmail (Composio)',
    program: PROGRAM,
    window: { chip: 'status' },
    initialState: { status: 'not_granted', messages: [] as DemoState['messages'] } satisfies DemoState,
    actions: [
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
      { name: 'connect', kind: 'mutation', args: z.object({}), handler: connect },
      { name: 'refresh', kind: 'mutation', args: z.object({}), handler: refresh },
      { name: 'revoke', kind: 'mutation', args: z.object({}), handler: revoke },
    ],
  })
}
