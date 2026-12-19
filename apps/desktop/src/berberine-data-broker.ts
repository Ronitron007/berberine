/**
 * The data broker of Electron main (spike `composio_dp_spike.calls.credentials`).
 *
 * The Composio project key never enters the Host. Every widget row and agent row runs in the Host process, and an agent
 * ships host code through `widget_install`, so a key in the Host is a key that any agent can read. Electron main keeps
 * the key in `$DSH_HOME/berberine/keys/composio.bin`, encrypted by `safeStorage` (a Keychain item of the app on macOS),
 * and makes each Composio call itself. The Host asks over its IPC channel with the message `berberine-data` and gets
 * results only: no key, no session, no SDK object.
 *
 * The key comes in once from the login shell environment (`BERBERINE_COMPOSIO_KEY`, else `COMPOSIO_API_KEY`).
 * {@link takeKey} stores it and removes both names from the environment of the Host. The operator should then remove it
 * from the shell profile, since host code can start a login shell of its own. A key field in the Settings tab of the
 * main widget is the later path.
 *
 * Host code can still ask for data through this channel, because main can not tell which widget in the Host asks. The
 * grants in the Host decide that. This broker only keeps the key out of reach.
 * @module berberine-data-broker
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { safeStorage, shell } from 'electron'
import type { DesktopHostChannel } from './host-process.ts'

/** The IPC message type of one request of the Host and of its answer. */
export const DATA_MESSAGE = 'berberine-data'

/** The environment names that carry the key into Electron main. Neither reaches the Host. */
export const KEY_ENV_NAMES = ['BERBERINE_COMPOSIO_KEY', 'COMPOSIO_API_KEY'] as const

/** The only host whose Connect Links main opens. */
const CONNECT_PREFIX = 'https://connect.composio.dev/'

/** The Composio user of this machine. */
const COMPOSIO_USER = 'berberine-owner'

/** The encrypted key file of a data home. */
export function keyFile(home: string): string {
  return join(home, 'berberine', 'keys', 'composio.bin')
}

/**
 * Store the key of an environment, encrypted, and give the environment without the key names.
 * @param env - the environment that Electron main read for the Host.
 * @param file - the encrypted key file.
 * @returns a copy of `env` with no key name.
 */
export function takeKey(env: NodeJS.ProcessEnv, file: string): NodeJS.ProcessEnv {
  const rest = { ...env }
  let key: string | undefined
  for (const name of KEY_ENV_NAMES) {
    const value = rest[name]
    delete rest[name]
    if (key === undefined && value !== undefined && value.length > 0) key = value
  }
  if (key !== undefined && safeStorage.isEncryptionAvailable()) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(file, safeStorage.encryptString(key), { mode: 0o600 })
  }
  return rest
}

function readKey(file: string): string | undefined {
  if (!existsSync(file) || !safeStorage.isEncryptionAvailable()) return undefined
  const key = safeStorage.decryptString(readFileSync(file))
  return key.length > 0 ? key : undefined
}

/** The part of a `@composio/core` session that the broker uses. */
interface Session {
  authorize(toolkit: string): Promise<{
    redirectUrl?: string | null
    waitForConnection(timeoutMs?: number): Promise<{ id: string }>
  }>
  execute(tool: string, args: Record<string, unknown>): Promise<{
    resultType?: string
    successful?: boolean
    data?: unknown
    error?: string | null
  }>
}

/** Make a session from a key. The default loads `@composio/core`, an optional dependency of the app. */
export type SessionFactory = (key: string) => Promise<Session>

const loadSession: SessionFactory = async (key) => {
  // A name in a variable keeps the bundler and the type check off the optional package.
  const name = '@composio/core'
  const { Composio } = await import(name) as {
    Composio: new (config: { apiKey: string, allowTracking: boolean }) => { create(user: string, options: { toolkits: string[] }): Promise<Session> }
  }
  return new Composio({ apiKey: key, allowTracking: false }).create(COMPOSIO_USER, { toolkits: ['gmail'] })
}

/** One request of the Host. */
type Request =
  | { readonly method: 'authorize' }
  | { readonly method: 'wait', readonly requestId: string, readonly timeoutMs: number }
  | { readonly method: 'open', readonly requestId: string }
  | { readonly method: 'gmail.fetch', readonly accountId: string, readonly maxResults: number, readonly query?: string }

type Answer = { readonly ok: true, readonly value: unknown } | { readonly ok: false, readonly code: string, readonly message: string }

class BrokerError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

function parseRequest(message: unknown): (Request & { readonly callId: number }) | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const m = message as Record<string, unknown>
  if (m.type !== DATA_MESSAGE || typeof m.callId !== 'number' || !Number.isSafeInteger(m.callId)) return undefined
  const callId = m.callId
  if (m.method === 'authorize') return { method: 'authorize', callId }
  if (m.method === 'wait' && typeof m.requestId === 'string' && typeof m.timeoutMs === 'number') {
    return { method: 'wait', requestId: m.requestId, timeoutMs: m.timeoutMs, callId }
  }
  if (m.method === 'open' && typeof m.requestId === 'string') return { method: 'open', requestId: m.requestId, callId }
  if (m.method === 'gmail.fetch' && typeof m.accountId === 'string' && typeof m.maxResults === 'number') {
    return {
      method: 'gmail.fetch', accountId: m.accountId, maxResults: m.maxResults, callId,
      ...(typeof m.query === 'string' ? { query: m.query } : {}),
    }
  }
  return undefined
}

/**
 * The channel of the broker, one per Electron main. Each Host start attaches to it.
 * @param file - the encrypted key file.
 * @param makeSession - the session factory; tests pass a fake.
 */
export function dataBrokerChannel(file: string, makeSession: SessionFactory = loadSession): DesktopHostChannel {
  let session: { key: string, session: Promise<Session> } | undefined
  const pending = new Map<string, { link: string, wait: (timeoutMs?: number) => Promise<{ id: string }> }>()
  let nextRequest = 0

  /** The session of the current key. A changed key makes a new session. */
  const current = (): { key: string, session: Promise<Session> } => {
    const key = readKey(file)
    if (key === undefined) throw new BrokerError('key-missing', 'No Composio key is stored in Electron main')
    if (session?.key !== key) session = { key, session: makeSession(key) }
    return session
  }

  async function run(request: Request): Promise<unknown> {
    if (request.method === 'authorize') {
      const started = await (await current().session).authorize('gmail')
      const link = started.redirectUrl ?? ''
      if (!link.startsWith(CONNECT_PREFIX)) throw new BrokerError('invalid-connect-link', 'The Connect Link is not on connect.composio.dev')
      const requestId = String(nextRequest++)
      pending.set(requestId, { link, wait: ms => started.waitForConnection(ms) })
      // The Host gets an id for the link, not the link: the link starts an OAuth grant into this Composio project.
      return { requestId }
    }
    if (request.method === 'open') {
      const entry = pending.get(request.requestId)
      if (entry === undefined) throw new BrokerError('connect-abandoned', 'No such Connect request')
      await shell.openExternal(entry.link)
      return {}
    }
    if (request.method === 'wait') {
      const entry = pending.get(request.requestId)
      if (entry === undefined) throw new BrokerError('connect-abandoned', 'No such Connect request')
      try {
        const account = await entry.wait(request.timeoutMs)
        return { accountId: account.id }
      } finally {
        pending.delete(request.requestId)
      }
    }
    const result = await (await current().session).execute('GMAIL_FETCH_EMAILS', {
      max_results: request.maxResults,
      ...(request.query === undefined ? {} : { query: request.query }),
      verbose: false,
      include_payload: false,
      connected_account_id: request.accountId,
    })
    if (result.resultType === 'failed' || result.resultType === 'blocked' || result.successful === false) {
      throw new BrokerError('adapter-failed', result.error ?? 'Gmail fetch failed')
    }
    return { data: result.data }
  }

  /** An error as the Host sees it, with the key cut out of its text. */
  function answerOf(error: unknown): Answer {
    const code = error instanceof BrokerError ? error.code : 'adapter-failed'
    const text = error instanceof Error ? error.message : String(error)
    const key = session?.key
    return { ok: false, code, message: key === undefined ? text : text.replaceAll(key, '[key]') }
  }

  return {
    attach(child) {
      return (message) => {
        const request = parseRequest(message)
        if (request === undefined) return false
        void run(request).then(
          (value): Answer => ({ ok: true, value }),
          answerOf,
        ).then((answer) => {
          // A Host that exited during the call gets no answer.
          if (child.connected) child.send({ type: DATA_MESSAGE, callId: request.callId, ...answer }, (_error) => {})
        })
        return true
      }
    },
  }
}
