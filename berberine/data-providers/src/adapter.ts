/**
 * Composio adapters: the broker of Electron main, which holds the key, and a fake for tests.
 * @module @berberine/data-providers/adapter
 */

import type {
  AuthorizeStart,
  ComposioAdapter,
  ConnectedAccount,
  GmailMessageSummary,
} from './types.ts'
import { DataProviderError, type DataProviderErrorCode } from './types.ts'

export interface FakeAdapterState {
  connections: ConnectedAccount[]
  connectLink?: string
  /** The Connect Links that `open()` opened. */
  opened: string[]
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
    opened: [],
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
        async open() {
          state.opened.push(link)
        },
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

/** The IPC message type of the broker of Electron main. It is `DATA_MESSAGE` of `apps/desktop/src/berberine-data-broker.ts`. */
const DATA_MESSAGE = 'berberine-data'
/** The time limit of one ask, beyond the Connect wait of the ask. */
const ASK_LIMIT_MS = 30_000

/**
 * The adapter of a Host with Electron main (`composio_dp_spike.calls.credentials`). Each call asks the broker of
 * Electron main, which holds the Composio key and makes the call. The Host gets results only.
 * @returns the adapter, or undefined in a Host with no IPC channel (a CLI host).
 */
export function createMainComposioAdapter(): ComposioAdapter | undefined {
  if (!process.connected || process.send === undefined) return undefined
  let nextCall = 0
  const ask = (request: Record<string, unknown>, limitMs = ASK_LIMIT_MS): Promise<Record<string, unknown>> => new Promise((resolve, reject) => {
    const callId = nextCall++
    const listen = (message: unknown): void => {
      if (typeof message !== 'object' || message === null) return
      const reply = message as Record<string, unknown>
      if (reply.type !== DATA_MESSAGE || reply.callId !== callId) return
      done()
      if (reply.ok === true) resolve((reply.value ?? {}) as Record<string, unknown>)
      else reject(new DataProviderError(String(reply.code) as DataProviderErrorCode, String(reply.message)))
    }
    const timer = setTimeout(() => {
      done()
      reject(new DataProviderError('unavailable', `Electron main did not answer in ${String(limitMs)} ms`))
    }, limitMs)
    function done(): void {
      clearTimeout(timer)
      process.off('message', listen)
    }
    process.on('message', listen)
    process.send!({ ...request, type: DATA_MESSAGE, callId }, (error: Error | null) => {
      if (error === null) return
      done()
      reject(new DataProviderError('unavailable', `the Host could not ask Electron main: ${error.message}`))
    })
  })
  return {
    // As the live adapter of #487: the broker finds the account through the Connect flow.
    async listConnections() {
      return []
    },
    async authorize() {
      const { requestId } = await ask({ method: 'authorize' })
      return {
        async open() {
          await ask({ method: 'open', requestId })
        },
        async waitForConnection(timeoutMs) {
          const { accountId } = await ask({ method: 'wait', requestId, timeoutMs }, timeoutMs + ASK_LIMIT_MS)
          return { accountId: String(accountId), toolkit: 'gmail' as const }
        },
      }
    },
    async executeGmailFetchEmails(input) {
      const { data } = await ask({ method: 'gmail.fetch', ...input })
      return summarizeGmailData(data)
    },
  }
}
