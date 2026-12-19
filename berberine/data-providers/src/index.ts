/**
 * Cordis host plugin: `ctx.dataProviders` — curated, read-only Composio-backed operations
 * with native consent, grants.json, and BYOK credentials (never env inheritance for agents).
 *
 * Spike findings: `docs/explore/composio-data-provider/spike-findings.md`.
 * @module @berberine/data-providers
 */
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type {} from '@deepseek-ai/dsh-credentials'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import type { DataProviderBinding } from './bind.ts'
import { createDenyConsentPrompt } from './consent.ts'
import { DataProvidersRuntime } from './runtime.ts'
import type {
  ComposioAdapter,
  DataProvidersOptions,
  DeclaredOperations,
  RequesterId,
} from './types.ts'

export type {
  AuthorizeStart,
  BrowserOpener,
  ComposioAdapter,
  ConnectedAccount,
  ConsentDecision,
  ConsentPrompt,
  ConsentRequest,
  DataOperationId,
  DataProviderErrorCode,
  DataProvidersOptions,
  DeclaredOperations,
  GrantRecord,
  GrantStatus,
  GrantStatusView,
  GmailMessageSummary,
  GmailMessagesListArgs,
  ReadResult,
  RequesterId,
  RequesterKind,
} from './types.ts'
export type { DataProviderBinding } from './bind.ts'
export { DataProviderError } from './types.ts'
export { OPERATIONS, OPERATION_IDS, COMPOSIO_GMAIL_FETCH_EMAILS, CONNECT_LINK_HOST, isValidConnectLink } from './catalog.ts'
export { createDenyConsentPrompt, createScriptedConsentPrompt, createElectronConsentPrompt, consentDialogCopy } from './consent.ts'
export { createFakeComposioAdapter, createLiveComposioAdapter, createRecordingBrowser, summarizeGmailData } from './adapter.ts'
export { GrantsStore, grantKey } from './grants-store.ts'
export { redactText, scrubForStorage, assertNoSecretsInGrants } from './redact.ts'
export { DataProvidersRuntime, createDataProvidersForTest } from './runtime.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    dataProviders: DataProvidersService
  }
}

export const name = 'berberine-data-providers'
export const inject = ['credentials']

export interface Config {
  /** Grants file. Defaults to `$DSH_HOME/berberine/data-providers/grants.json`. */
  grantsFile?: string
  /** Credential ref for the BYOK Composio project key. Default `COMPOSIO_API_KEY`. */
  apiKeyRef?: string
  /** Minimum ms between live reads per grant+operation. Default 5000. */
  minReadIntervalMs?: number
  /** Connect wait timeout. Default 120000. */
  connectTimeoutMs?: number
}

function definedOptions(config: Config): DataProvidersOptions & { apiKeyRef?: string } {
  return {
    ...(config.grantsFile === undefined ? {} : { grantsFile: config.grantsFile }),
    ...(config.apiKeyRef === undefined ? {} : { apiKeyRef: config.apiKeyRef }),
    ...(config.minReadIntervalMs === undefined ? {} : { minReadIntervalMs: config.minReadIntervalMs }),
    ...(config.connectTimeoutMs === undefined ? {} : { connectTimeoutMs: config.connectTimeoutMs }),
  }
}

export class DataProvidersService extends Service {
  private readonly runtime: DataProvidersRuntime

  constructor(ctx: Context, options: DataProvidersOptions & { apiKeyRef?: string } = {}) {
    super(ctx, 'dataProviders')
    const grantsFile = options.grantsFile ?? dshHomePath('berberine/data-providers/grants.json')
    const apiKeyRef = options.apiKeyRef ?? 'COMPOSIO_API_KEY'
    this.runtime = new DataProvidersRuntime({
      grantsFile,
      apiKeyRef,
      consent: options.consent ?? createDenyConsentPrompt(),
      browser: options.browser ?? {
        async open() {
          throw new Error('No browser opener is configured for Connect Links')
        },
      },
      resolveApiKey: options.resolveApiKey ?? (async () => {
        const credentials = ctx.get('credentials')
        if (credentials === undefined) return undefined
        const resolved = await credentials.resolve(credentialRef(apiKeyRef))
        return resolved?.value
      }),
      ...(options.adapter === undefined ? {} : { adapter: options.adapter }),
      ...(options.minReadIntervalMs === undefined ? {} : { minReadIntervalMs: options.minReadIntervalMs }),
      ...(options.connectTimeoutMs === undefined ? {} : { connectTimeoutMs: options.connectTimeoutMs }),
      ...(options.now === undefined ? {} : { now: options.now }),
    })
  }

  grantsStore() {
    return this.runtime.store
  }

  setAdapter(adapter: ComposioAdapter): void {
    this.runtime.setAdapter(adapter)
  }

  bind(requester: RequesterId, operations: DeclaredOperations): DataProviderBinding {
    return this.runtime.bind(requester, operations)
  }
}

export function apply(ctx: Context, config: Config = {}): void {
  new DataProvidersService(ctx, definedOptions(config))
}
