/**
 * Composio adapter interface, fake for tests, and live BYOK adapter.
 * @module @berberine/data-providers/adapter
 */

import { isValidConnectLink } from './catalog.ts'
import { redactText } from './redact.ts'
import type {
  AuthorizeStart,
  BrowserOpener,
  ComposioAdapter,
  ConnectedAccount,
  GmailMessageSummary,
} from './types.ts'
import { DataProviderError } from './types.ts'

export interface FakeAdapterState {
  connections: ConnectedAccount[]
  connectLink?: string
  /** When set, waitForConnection rejects with this code after the given ms (0 = immediate). */
  waitOutcome?: { code: 'connect-timeout' | 'connect-abandoned' | 'account', account?: ConnectedAccount, delayMs?: number }
  fetchEmails?: (input: { accountId: string, maxResults: number, query?: string }) => Promise<readonly GmailMessageSummary[]>
  authorizeCalls: number
  executeCalls: number
  lastExecute?: { accountId: string, maxResults: number, query?: string }
}

/** In-memory adapter for unit tests. */
export function createFakeComposioAdapter(initial: Partial<FakeAdapterState> = {}): ComposioAdapter & { readonly state: FakeAdapterState } {
  const state: FakeAdapterState = {
    connections: initial.connections ?? [],
    connectLink: initial.connectLink ?? 'https://connect.composio.dev/link/ln_test',
    authorizeCalls: 0,
    executeCalls: 0,
    ...(initial.waitOutcome === undefined ? {} : { waitOutcome: initial.waitOutcome }),
    ...(initial.fetchEmails === undefined ? {} : { fetchEmails: initial.fetchEmails }),
  }
  return {
    state,
    async listConnections() {
      return state.connections
    },
    async authorize() {
      state.authorizeCalls += 1
      const link = state.connectLink ?? 'https://connect.composio.dev/link/ln_test'
      const start: AuthorizeStart = {
        connectLink: link,
        async waitForConnection(_timeoutMs) {
          const outcome = state.waitOutcome
          if (outcome === undefined) {
            const account = state.connections[0] ?? { accountId: 'ca_test', toolkit: 'gmail' as const }
            if (state.connections.length === 0) state.connections = [account]
            return account
          }
          const delay = outcome.delayMs ?? 0
          if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
          if (outcome.code === 'account') {
            const account = outcome.account ?? { accountId: 'ca_new', toolkit: 'gmail' as const }
            state.connections = [account]
            return account
          }
          throw new DataProviderError(outcome.code, outcome.code === 'connect-timeout' ? 'Connect timed out' : 'Connect abandoned')
        },
      }
      return start
    },
    async executeGmailFetchEmails(input) {
      state.executeCalls += 1
      state.lastExecute = input
      if (state.fetchEmails) return state.fetchEmails(input)
      return [
        {
          id: 'm1',
          threadId: 't1',
          subject: 'Hello',
          from: 'a@example.com',
          date: '2026-12-19T00:00:00.000Z',
          snippet: 'Hi',
        },
      ]
    },
  }
}

export interface LiveComposioAdapterOptions {
  readonly apiKey: string
  /** Optional dynamic import of `@composio/core` for tests. */
  readonly loadSdk?: () => Promise<typeof import('@composio/core')>
  readonly userId?: string
}

type SessionLike = Awaited<ReturnType<InstanceType<typeof import('@composio/core').Composio>['create']>>

/**
 * Live BYOK adapter. Never logs the API key or Connect Link.
 * Telemetry is off (`allowTracking: false`). The key comes from credentials, not process.env inheritance for agents.
 */
export function createLiveComposioAdapter(options: LiveComposioAdapterOptions): ComposioAdapter {
  const userId = options.userId ?? 'berberine-owner'
  let sessionPromise: Promise<SessionLike> | undefined

  const session = async (): Promise<SessionLike> => {
    if (sessionPromise) return sessionPromise
    sessionPromise = (async () => {
      const load = options.loadSdk ?? (() => import('@composio/core'))
      const { Composio } = await load()
      const composio = new Composio({ apiKey: options.apiKey, allowTracking: false })
      return composio.create(userId, { toolkits: ['gmail'] })
    })()
    return sessionPromise
  }

  return {
    async listConnections() {
      // Spike: the live path discovers accounts through authorize/wait; list is filled by the service after connect.
      // A fuller spike can call connectedAccounts.list when the SDK surface is pinned.
      return []
    },
    async authorize() {
      const s = await session()
      const request = await s.authorize('gmail')
      const connectLink = request.redirectUrl ?? ''
      if (!isValidConnectLink(connectLink)) {
        throw new DataProviderError('invalid-connect-link', 'Connect Link host is not connect.composio.dev')
      }
      return {
        connectLink,
        async waitForConnection(timeoutMs) {
          try {
            const account = await request.waitForConnection(timeoutMs)
            return { accountId: account.id, toolkit: 'gmail' as const }
          } catch (error) {
            const message = redactText(error instanceof Error ? error.message : String(error))
            if (/timeout/i.test(message)) throw new DataProviderError('connect-timeout', message)
            throw new DataProviderError('connect-abandoned', message)
          }
        },
      }
    },
    async executeGmailFetchEmails(input) {
      const s = await session()
      const result = await s.execute('GMAIL_FETCH_EMAILS', {
        max_results: input.maxResults,
        ...(input.query === undefined ? {} : { query: input.query }),
        verbose: false,
        include_payload: false,
        connected_account_id: input.accountId,
      })
      const failed = result.resultType === 'failed' || result.resultType === 'blocked' || result.successful === false
      if (failed) {
        throw new DataProviderError('adapter-failed', redactText(result.error ?? 'Gmail fetch failed'))
      }
      return summarizeGmailData(result.data)
    },
  }
}

/** Map Composio GMAIL_FETCH_EMAILS payloads into safe summary fields only. */
export function summarizeGmailData(data: unknown): GmailMessageSummary[] {
  const root = data as { messages?: unknown, data?: { messages?: unknown } } | unknown[] | null
  const list = Array.isArray(root)
    ? root
    : Array.isArray((root as { messages?: unknown })?.messages)
      ? (root as { messages: unknown[] }).messages
      : Array.isArray((root as { data?: { messages?: unknown } })?.data?.messages)
        ? ((root as { data: { messages: unknown[] } }).data.messages)
        : []
  return list.map((item) => {
    const row = item as Record<string, unknown>
    const headers = (row.payload as { headers?: { name: string, value: string }[] } | undefined)?.headers ?? []
    const header = (name: string): string => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? ''
    return {
      id: String(row.id ?? row.messageId ?? ''),
      threadId: String(row.threadId ?? row.thread_id ?? ''),
      subject: String(row.subject ?? header('Subject') ?? ''),
      from: String(row.from ?? row.sender ?? header('From') ?? ''),
      date: String(row.date ?? row.messageTimestamp ?? header('Date') ?? ''),
      snippet: String(row.snippet ?? row.preview ?? ''),
    }
  }).filter((m) => m.id.length > 0)
}

/** Open a validated Connect Link in the system browser. */
export async function openConnectLink(browser: BrowserOpener, url: string): Promise<void> {
  if (!isValidConnectLink(url)) {
    throw new DataProviderError('invalid-connect-link', 'Refusing to open a Connect Link that is not https://connect.composio.dev/…')
  }
  await browser.open(url)
}

/** No-op browser for tests that only check validation. */
export function createRecordingBrowser(): BrowserOpener & { readonly opened: string[] } {
  const opened: string[] = []
  return {
    opened,
    async open(url) {
      opened.push(url)
    },
  }
}
