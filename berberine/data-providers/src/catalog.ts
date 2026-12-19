/**
 * Strictly read-only named operations for `ctx.dataProviders`.
 * @module @berberine/data-providers/catalog
 */

import type { DataOperationId, GmailMessagesListArgs } from './types.ts'

/** Composio tool slug used under `gmail.messages.list`. Read-only list/fetch of message metadata. */
export const COMPOSIO_GMAIL_FETCH_EMAILS = 'GMAIL_FETCH_EMAILS' as const

/** Allowed Connect Link host for authorize() redirects. */
export const CONNECT_LINK_HOST = 'connect.composio.dev'

export interface OperationSpec {
  readonly id: DataOperationId
  readonly title: string
  readonly description: string
  readonly toolkit: 'gmail'
  readonly composioTool: typeof COMPOSIO_GMAIL_FETCH_EMAILS
  readonly readOnly: true
}

export const OPERATIONS: Record<DataOperationId, OperationSpec> = {
  'gmail.messages.list': {
    id: 'gmail.messages.list',
    title: 'List Gmail messages',
    description: 'Read recent Gmail message summaries (id, thread, subject, from, date, snippet). No send or modify.',
    toolkit: 'gmail',
    composioTool: COMPOSIO_GMAIL_FETCH_EMAILS,
    readOnly: true,
  },
}

export const OPERATION_IDS = Object.keys(OPERATIONS) as DataOperationId[]

export function isDataOperationId(value: string): value is DataOperationId {
  return Object.hasOwn(OPERATIONS, value)
}

export function sameOperations(a: readonly DataOperationId[], b: readonly DataOperationId[]): boolean {
  if (a.length !== b.length) return false
  const left = [...a].sort()
  const right = [...b].sort()
  return left.every((id, i) => id === right[i])
}

export function normalizeListArgs(args: GmailMessagesListArgs | undefined): { maxResults: number, query?: string } {
  const maxResults = Math.min(Math.max(args?.maxResults ?? 10, 1), 50)
  const query = args?.query?.trim()
  return query === undefined || query.length === 0 ? { maxResults } : { maxResults, query }
}

/** Validate a Connect Link URL before opening the system browser. */
export function isValidConnectLink(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  return parsed.protocol === 'https:' && parsed.hostname === CONNECT_LINK_HOST
}
