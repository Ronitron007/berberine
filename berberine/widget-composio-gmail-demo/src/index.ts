/**
 * Opt-in demo widget: list recent Gmail messages through `ctx.dataProviders`.
 * The row is disabled by default (`cordis.patch.yml`). Enable it only for live BYOK testing.
 * @module @berberine/widget-composio-gmail-demo
 */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type { DataProviderBinding } from '@berberine/data-providers'
import type {} from '@berberine/widgets'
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
export const inject = ['widgets', 'dataProviders']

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

function connectHandler(bound: DataProviderBinding) {
  return async (_args: Record<string, never>, w: { update: (fn: (state: DemoState) => DemoState) => unknown }) => {
    try {
      const status = await bound.requestGrant()
      return w.update((state) => ({
        ...state,
        status: status.status,
        ...(status.lastError === undefined ? {} : { error: status.lastError }),
      }))
    } catch (error) {
      return w.update((state) => ({ ...withError(state, errorText(error)), status: 'not_granted' }))
    }
  }
}

function refreshHandler(bound: DataProviderBinding) {
  return async (_args: Record<string, never>, w: { update: (fn: (state: DemoState) => DemoState) => unknown }) => {
    try {
      const result = await bound.read('gmail.messages.list', { maxResults: 10 })
      const status = await bound.status()
      const next: DemoState = {
        status: status.status,
        messages: result.messages.map((m) => ({
          id: m.id,
          subject: m.subject,
          from: m.from,
          date: m.date,
          snippet: m.snippet,
        })),
      }
      return w.update(() => next)
    } catch (error) {
      return w.update((state) => withError(state, errorText(error)))
    }
  }
}

function revokeHandler(bound: DataProviderBinding) {
  return async (_args: Record<string, never>, w: { update: (fn: (state: DemoState) => DemoState) => unknown }) => {
    const status = await bound.revokeGrant()
    const next: DemoState = {
      status: status.status,
      messages: [],
      ...(status.lastError === undefined ? {} : { error: status.lastError }),
    }
    return w.update(() => next)
  }
}

export function apply(ctx: Context): void {
  const bound = ctx.dataProviders.bind({
    kind: 'first-party-widget',
    id: widgetSlugs[0],
    pluginId: '@berberine/widget-composio-gmail-demo',
    sourcePackage: '@berberine/widget-composio-gmail-demo',
  }, ['gmail.messages.list'])

  ctx.widgets.register({
    slug: widgetSlugs[0],
    title: 'Gmail (Composio)',
    program: PROGRAM,
    window: { chip: 'status' },
    initialState: { status: 'not_granted', messages: [] as DemoState['messages'] } satisfies DemoState,
    actions: [
      { name: 'get', kind: 'query', handler: (_args, w) => w.state },
      { name: 'connect', kind: 'mutation', args: z.object({}), handler: connectHandler(bound) },
      { name: 'refresh', kind: 'mutation', args: z.object({}), handler: refreshHandler(bound) },
      { name: 'revoke', kind: 'mutation', args: z.object({}), handler: revokeHandler(bound) },
    ],
  })
}
