/**
 * Caller-bound handle returned by `ctx.dataProviders.bind(...)`.
 * @module @berberine/data-providers/bind
 */

import type {
  DeclaredOperations,
  GrantStatusView,
  GmailMessagesListArgs,
  ReadResult,
  RequesterId,
} from './types.ts'

/** Bound API for one requester. Internal to the runtime: widgets get it only through `w.data` (spike data_identity). */
export interface DataProviderBinding {
  readonly requester: RequesterId
  readonly operations: DeclaredOperations
  status(): Promise<GrantStatusView>
  requestGrant(): Promise<GrantStatusView>
  read(operation: 'gmail.messages.list', args?: GmailMessagesListArgs): Promise<ReadResult>
  revokeGrant(): Promise<GrantStatusView>
  onStatusChange(listener: (status: GrantStatusView) => void): () => void
}
