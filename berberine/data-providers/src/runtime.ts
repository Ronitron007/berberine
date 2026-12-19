/**
 * Host-side grant / connect / read runtime used by `ctx.dataProviders`.
 * Cordis-free so unit tests can drive it with a fake adapter.
 * @module @berberine/data-providers/runtime
 */

import { createFakeComposioAdapter, createLiveComposioAdapter, createRecordingBrowser, openConnectLink } from './adapter.ts'
import type { DataProviderBinding } from './bind.ts'
import { isDataOperationId, normalizeListArgs, sameOperations } from './catalog.ts'
import { createDenyConsentPrompt } from './consent.ts'
import { GrantsStore, viewOf } from './grants-store.ts'
import { redactText } from './redact.ts'
import type {
  BrowserOpener,
  ComposioAdapter,
  ConsentPrompt,
  DataOperationId,
  DataProvidersOptions,
  DeclaredOperations,
  GrantRecord,
  GrantStatusView,
  GmailMessagesListArgs,
  ReadResult,
  RequesterId,
} from './types.ts'
import { DataProviderError } from './types.ts'

const DEFAULT_MIN_READ_MS = 5_000
const DEFAULT_CONNECT_TIMEOUT_MS = 120_000

export class DataProvidersRuntime {
  readonly store: GrantsStore
  private readonly consent: ConsentPrompt
  private readonly browser: BrowserOpener
  private adapter: ComposioAdapter | undefined
  private readonly resolveApiKey: () => Promise<string | undefined>
  private readonly minReadIntervalMs: number
  private readonly connectTimeoutMs: number
  private readonly now: () => number
  private readonly listeners = new Map<string, Set<(status: GrantStatusView) => void>>()
  private readonly lastReadAt = new Map<string, number>()
  private readonly cache = new Map<string, { at: number, result: ReadResult }>()
  /** One in-flight requestGrant per requester key (consent + connect). */
  private readonly grantInFlight = new Map<string, Promise<GrantStatusView>>()
  private readonly apiKeyRef: string

  constructor(options: DataProvidersOptions & { apiKeyRef?: string }) {
    if (options.grantsFile === undefined) throw new Error('grantsFile is required')
    this.store = new GrantsStore(options.grantsFile)
    this.consent = options.consent!
    this.browser = options.browser!
    this.adapter = options.adapter
    this.apiKeyRef = options.apiKeyRef ?? 'COMPOSIO_API_KEY'
    this.resolveApiKey = options.resolveApiKey ?? (async () => undefined)
    this.minReadIntervalMs = options.minReadIntervalMs ?? DEFAULT_MIN_READ_MS
    this.connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
    this.now = options.now ?? Date.now
  }

  setAdapter(adapter: ComposioAdapter): void {
    this.adapter = adapter
  }

  bind(requester: RequesterId, operations: DeclaredOperations): DataProviderBinding {
    if (operations.length === 0) throw new DataProviderError('undeclared-operation', 'bind() needs at least one operation')
    for (const op of operations) {
      if (!isDataOperationId(op)) throw new DataProviderError('undeclared-operation', `unknown operation ${op}`)
    }
    const key = `${requester.kind}:${requester.id}`
    const emit = async (): Promise<GrantStatusView> => {
      const record = await this.store.get(requester.kind, requester.id)
      const view = viewOf(record, operations)
      for (const listener of this.listeners.get(key) ?? []) listener(view)
      return view
    }

    return {
      requester,
      operations,
      status: async () => {
        const record = await this.store.get(requester.kind, requester.id)
        if (record !== undefined && !sameOperations(record.operations, operations) && record.status !== 'not_granted') {
          return {
            status: 'not_granted',
            operations: record.operations,
            lastError: 'operations-changed',
            ...(record.accountId === undefined ? {} : { accountId: record.accountId }),
          }
        }
        return viewOf(record, operations)
      },
      requestGrant: async () => {
        const view = await this.requestGrant(requester, operations)
        await emit()
        return view
      },
      read: async (operation, args) => this.read(requester, operations, operation, args),
      revokeGrant: async () => {
        const now = this.now()
        const previous = await this.store.get(requester.kind, requester.id)
        await this.store.set({
          requesterKind: requester.kind,
          requesterId: requester.id,
          pluginId: requester.pluginId,
          sourcePackage: requester.sourcePackage,
          operations: previous?.operations ?? operations,
          status: 'not_granted',
          updatedAt: now,
          createdAt: previous?.createdAt ?? now,
          lastError: 'revoked',
        })
        this.cache.clear()
        this.lastReadAt.clear()
        return emit()
      },
      onStatusChange: (listener) => {
        const set = this.listeners.get(key) ?? new Set()
        set.add(listener)
        this.listeners.set(key, set)
        return () => {
          set.delete(listener)
          if (set.size === 0) this.listeners.delete(key)
        }
      },
    }
  }

  private async ensureAdapter(): Promise<ComposioAdapter> {
    if (this.adapter) return this.adapter
    const key = await this.resolveApiKey()
    if (key === undefined || key.length === 0) {
      throw new DataProviderError('key-missing', `Store a Composio project key as credential ref ${this.apiKeyRef} (credentials-local). Do not put it in env for agent child processes.`)
    }
    this.adapter = createLiveComposioAdapter({ apiKey: key })
    return this.adapter
  }

  private async requestGrant(requester: RequesterId, operations: DeclaredOperations): Promise<GrantStatusView> {
    const key = `${requester.kind}:${requester.id}`
    const inflight = this.grantInFlight.get(key)
    if (inflight !== undefined) return inflight

    const run = (async (): Promise<GrantStatusView> => {
      const existing = await this.store.get(requester.kind, requester.id)
      // spike data_identity: a grant names the Loader row that the operator allowed; a new row (a new install) asks again.
      if (existing?.status === 'ready' && existing.pluginId === requester.pluginId
        && sameOperations(existing.operations, operations) && existing.accountId !== undefined) {
        return viewOf(existing, operations)
      }

      const decision = await this.consent.request({ requester, operations })
      const now = this.now()
      if (decision !== 'allow') {
        const denied: GrantRecord = {
          requesterKind: requester.kind,
          requesterId: requester.id,
          pluginId: requester.pluginId,
          sourcePackage: requester.sourcePackage,
          operations,
          status: 'not_granted',
          updatedAt: now,
          createdAt: existing?.createdAt ?? now,
          lastError: 'denied',
        }
        await this.store.set(denied)
        throw new DataProviderError('denied', 'The operator denied the grant')
      }

      return this.runConnect(requester, operations, existing)
    })().finally(() => {
      this.grantInFlight.delete(key)
    })

    this.grantInFlight.set(key, run)
    return run
  }

  private async runConnect(
    requester: RequesterId,
    operations: DeclaredOperations,
    existing: GrantRecord | undefined,
  ): Promise<GrantStatusView> {
    const now = this.now()
    const base: GrantRecord = {
      requesterKind: requester.kind,
      requesterId: requester.id,
      pluginId: requester.pluginId,
      sourcePackage: requester.sourcePackage,
      operations,
      status: 'needs_connection',
      updatedAt: now,
      createdAt: existing?.createdAt ?? now,
    }
    await this.store.set(base)

    let adapter: ComposioAdapter
    try {
      adapter = await this.ensureAdapter()
    } catch (error) {
      const code = error instanceof DataProviderError ? error.code : 'unavailable'
      await this.store.set({ ...base, status: 'unavailable', updatedAt: this.now(), lastError: code })
      throw error instanceof DataProviderError ? error : new DataProviderError('unavailable', redactText(String(error)))
    }

    const connections = await adapter.listConnections('gmail')
    if (connections.length > 1) {
      await this.failGrant(base, 'multiple-accounts', 'Multiple Gmail accounts are connected; pin one account before granting')
    }
    if (connections.length === 1) {
      return this.pinReady(base, operations, connections[0]!.accountId, existing?.accountId)
    }

    await this.store.set({ ...base, status: 'connecting', updatedAt: this.now() })
    let authorize: Awaited<ReturnType<ComposioAdapter['authorize']>>
    try {
      authorize = await adapter.authorize('gmail')
    } catch (error) {
      const code = error instanceof DataProviderError ? error.code : 'adapter-failed'
      await this.store.set({ ...base, status: 'needs_connection', updatedAt: this.now(), lastError: code })
      throw error instanceof DataProviderError ? error : new DataProviderError('adapter-failed', redactText(String(error)))
    }

    try {
      await openConnectLink(this.browser, authorize.connectLink)
    } catch (error) {
      await this.store.set({ ...base, status: 'needs_connection', updatedAt: this.now(), lastError: 'invalid-connect-link' })
      throw error instanceof DataProviderError ? error : new DataProviderError('invalid-connect-link', redactText(String(error)))
    }

    try {
      const account = await authorize.waitForConnection(this.connectTimeoutMs)
      const after = await adapter.listConnections('gmail')
      const known = after.length > 0 ? after : [account]
      if (known.length > 1) {
        await this.failGrant(base, 'multiple-accounts', 'Multiple Gmail accounts are connected after authorize')
      }
      return this.pinReady(base, operations, known[0]?.accountId ?? account.accountId, existing?.accountId)
    } catch (error) {
      if (error instanceof DataProviderError) {
        const status = error.code === 'connect-timeout' || error.code === 'connect-abandoned' ? 'needs_connection' : 'unavailable'
        await this.store.set({ ...base, status, updatedAt: this.now(), lastError: error.code })
        throw error
      }
      await this.store.set({ ...base, status: 'needs_connection', updatedAt: this.now(), lastError: 'connect-abandoned' })
      throw new DataProviderError('connect-abandoned', redactText(String(error)))
    }
  }

  private async failGrant(base: GrantRecord, code: 'multiple-accounts' | 'account-mismatch', message: string): Promise<never> {
    await this.store.set({ ...base, status: 'unavailable', updatedAt: this.now(), lastError: code })
    throw new DataProviderError(code, message)
  }

  private async pinReady(
    base: GrantRecord,
    operations: DeclaredOperations,
    accountId: string,
    pinned: string | undefined,
  ): Promise<GrantStatusView> {
    if (pinned !== undefined && pinned !== accountId) {
      await this.store.set({ ...base, status: 'unavailable', updatedAt: this.now(), lastError: 'account-mismatch', accountId: pinned })
      throw new DataProviderError('account-mismatch', 'Connected Gmail account does not match the pinned accountId')
    }
    const ready: GrantRecord = { ...base, status: 'ready', accountId, updatedAt: this.now() }
    await this.store.set(ready)
    return viewOf(ready, operations)
  }

  private async read(
    requester: RequesterId,
    declared: DeclaredOperations,
    operation: DataOperationId,
    args: GmailMessagesListArgs | undefined,
  ): Promise<ReadResult> {
    if (!declared.includes(operation)) {
      throw new DataProviderError('undeclared-operation', `Operation ${operation} was not declared in bind()`)
    }
    const record = await this.store.get(requester.kind, requester.id)
    if (record === undefined || record.status === 'not_granted') {
      if (record?.lastError === 'revoked') {
        throw new DataProviderError('revoked', 'The grant was revoked; request again')
      }
      throw new DataProviderError('not-granted', 'Call requestGrant() and get operator consent first')
    }
    if (!sameOperations(record.operations, declared)) {
      throw new DataProviderError('operations-changed', 'Declared operations changed; request a new grant')
    }
    if (record.status === 'reauth_required') {
      throw new DataProviderError('reauth-required', 'The connected account needs re-authorization')
    }
    if (record.status === 'connecting') {
      throw new DataProviderError('connecting', 'A Connect flow is already in progress')
    }
    if (record.status === 'needs_connection') {
      throw new DataProviderError('needs-connection', 'Finish connecting Gmail before reading')
    }
    if (record.status === 'unavailable') {
      throw new DataProviderError('unavailable', record.lastError ?? 'Grant is unavailable')
    }
    if (record.status !== 'ready' || record.accountId === undefined) {
      throw new DataProviderError('not-granted', 'Grant is not ready')
    }

    const normalized = normalizeListArgs(args)
    const cacheKey = `${requester.kind}:${requester.id}:${operation}:${normalized.maxResults}:${normalized.query ?? ''}`
    const now = this.now()
    const cached = this.cache.get(cacheKey)
    if (cached !== undefined && now - cached.at < this.minReadIntervalMs) {
      return cached.result
    }
    const last = this.lastReadAt.get(cacheKey)
    if (last !== undefined && now - last < this.minReadIntervalMs) {
      if (cached !== undefined) return cached.result
      throw new DataProviderError('rate-limited', `Wait ${this.minReadIntervalMs}ms between live Gmail reads`)
    }

    const again = await this.store.get(requester.kind, requester.id)
    if (again === undefined || again.status !== 'ready' || again.lastError === 'revoked') {
      throw new DataProviderError('revoked', 'The grant was revoked; read stopped')
    }
    if (again.accountId !== record.accountId) {
      throw new DataProviderError('account-mismatch', 'Pinned accountId changed')
    }

    const adapter = await this.ensureAdapter()
    const messages = await adapter.executeGmailFetchEmails({
      accountId: record.accountId,
      maxResults: normalized.maxResults,
      ...(normalized.query === undefined ? {} : { query: normalized.query }),
    })
    const result: ReadResult = { operation: 'gmail.messages.list', messages }
    this.lastReadAt.set(cacheKey, this.now())
    this.cache.set(cacheKey, { at: this.now(), result })
    return result
  }
}

/** Cordis-free factory for unit tests (no `@deepseek-ai/cordis` load). */
export function createDataProvidersForTest(options: DataProvidersOptions = {}): DataProvidersRuntime {
  const grantsFile = options.grantsFile ?? `${process.env.TMPDIR ?? '/tmp'}/berberine-data-providers-test-${process.pid}-${Date.now()}.json`
  return new DataProvidersRuntime({
    ...options,
    grantsFile,
    consent: options.consent ?? createDenyConsentPrompt(),
    browser: options.browser ?? createRecordingBrowser(),
    adapter: options.adapter ?? createFakeComposioAdapter(),
    resolveApiKey: options.resolveApiKey ?? (async () => 'test-key'),
    minReadIntervalMs: options.minReadIntervalMs ?? 50,
    connectTimeoutMs: options.connectTimeoutMs ?? 1_000,
  })
}
