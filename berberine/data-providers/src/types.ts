/**
 * Public types for the Composio data-providers spike (`ctx.dataProviders`).
 * @module @berberine/data-providers/types
 */

/** Who is asking for a grant. First-party widgets, agent-written widgets, and agents are all allowed. */
export type RequesterKind = 'first-party-widget' | 'agent-widget' | 'agent'

/** Stable identity of a caller that binds to grants. */
export interface RequesterId {
  readonly kind: RequesterKind
  /** Widget slug, or agent id from the MCP bearer. */
  readonly id: string
  /** Cordis / npm package that owns the caller, shown in the consent dialog. */
  readonly pluginId: string
  /** Source package path or label for the dialog (may match pluginId). */
  readonly sourcePackage: string
}

/** Grant lifecycle for one requester binding. */
export type GrantStatus =
  | 'not_granted'
  | 'needs_connection'
  | 'connecting'
  | 'ready'
  | 'reauth_required'
  | 'unavailable'

/** One named read-only operation in the Berberine catalog. */
export type DataOperationId = 'gmail.messages.list'

/** Declared operations on a bind() handle. Changing them after grant requires re-consent. */
export type DeclaredOperations = readonly DataOperationId[]

/** Safe Gmail message summary returned by `gmail.messages.list`. */
export interface GmailMessageSummary {
  readonly id: string
  readonly threadId: string
  readonly subject: string
  readonly from: string
  readonly date: string
  readonly snippet: string
}

/** Args for `gmail.messages.list`. */
export interface GmailMessagesListArgs {
  readonly maxResults?: number
  readonly query?: string
}

/** Result of a typed read. */
export type ReadResult =
  | { readonly operation: 'gmail.messages.list', readonly messages: readonly GmailMessageSummary[] }

/** Persistent grant record. Never stores API keys, Connect Links, or OAuth tokens. */
export interface GrantRecord {
  readonly requesterKind: RequesterKind
  readonly requesterId: string
  readonly pluginId: string
  readonly sourcePackage: string
  readonly operations: DeclaredOperations
  readonly status: GrantStatus
  /** Pinned Composio connected-account id after a successful connect. */
  readonly accountId?: string
  readonly updatedAt: number
  readonly createdAt: number
  /** Last denial or failure code for diagnostics (never a secret). */
  readonly lastError?: string
}

/** Status view returned by bind().status() and onStatusChange. */
export interface GrantStatusView {
  readonly status: GrantStatus
  readonly operations: DeclaredOperations
  readonly accountId?: string
  readonly lastError?: string
}

/** Coded refusal from the data-providers service. */
export type DataProviderErrorCode =
  | 'not-granted'
  | 'denied'
  | 'undeclared-operation'
  | 'operations-changed'
  | 'revoked'
  | 'needs-connection'
  | 'connecting'
  | 'connect-timeout'
  | 'connect-abandoned'
  | 'invalid-connect-link'
  | 'multiple-accounts'
  | 'account-mismatch'
  | 'reauth-required'
  | 'unavailable'
  | 'rate-limited'
  | 'key-missing'
  | 'adapter-failed'

export class DataProviderError extends Error {
  readonly code: DataProviderErrorCode

  constructor(code: DataProviderErrorCode, message: string) {
    super(message)
    this.name = 'DataProviderError'
    this.code = code
  }
}

/** Payload shown in the native consent dialog. */
export interface ConsentRequest {
  readonly requester: RequesterId
  readonly operations: DeclaredOperations
}

export type ConsentDecision = 'allow' | 'deny'

/** Injectable consent UI (Electron dialog in product; fake in tests). */
export interface ConsentPrompt {
  request(input: ConsentRequest): Promise<ConsentDecision>
}

/** Injectable system-browser opener for Connect Links. */
export interface BrowserOpener {
  open(url: string): Promise<void>
}

/** One connected Gmail account known to the adapter. */
export interface ConnectedAccount {
  readonly accountId: string
  readonly toolkit: 'gmail'
  readonly label?: string
}

/** Result of starting an authorize() flow. The Connect Link must never leave the host. */
export interface AuthorizeStart {
  readonly connectLink: string
  waitForConnection(timeoutMs: number): Promise<ConnectedAccount>
}

/** Private Composio (or fake) adapter used by the service. */
export interface ComposioAdapter {
  listConnections(toolkit: 'gmail'): Promise<readonly ConnectedAccount[]>
  authorize(toolkit: 'gmail'): Promise<AuthorizeStart>
  executeGmailFetchEmails(input: {
    readonly accountId: string
    readonly maxResults: number
    readonly query?: string
  }): Promise<readonly GmailMessageSummary[]>
}

/** Options for creating the service in tests. */
export interface DataProvidersOptions {
  readonly grantsFile?: string
  readonly consent?: ConsentPrompt
  readonly browser?: BrowserOpener
  readonly adapter?: ComposioAdapter
  /** Resolve the BYOK Composio API key. Defaults to credentials + COMPOSIO_API_KEY ref. */
  readonly resolveApiKey?: () => Promise<string | undefined>
  /** Minimum ms between live reads of the same operation for one grant. */
  readonly minReadIntervalMs?: number
  /** Connect wait timeout. */
  readonly connectTimeoutMs?: number
  /** Clock for tests. */
  readonly now?: () => number
}
