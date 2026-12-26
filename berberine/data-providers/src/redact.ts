/**
 * Strip secrets and Connect Links from values that may be logged or returned.
 * @module @berberine/data-providers/redact
 */

const SECRETISH = /(?:api[_-]?key|authorization|bearer|token|secret|password|connect\.composio\.dev\/\S+)/gi
const CONNECT_LINK = /https:\/\/connect\.composio\.dev\/[^\s"'`]+/gi

/** Redact known secret patterns from a log or error string. */
export function redactText(text: string): string {
  return text.replace(CONNECT_LINK, '[connect-link]').replace(SECRETISH, '[redacted]')
}

/** Deep-clone JSON-safe data while dropping keys that look like secrets. */
export function scrubForStorage(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return typeof value === 'string' ? redactText(value) : value
  }
  if (Array.isArray(value)) return value.map(scrubForStorage)
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (/apiKey|api_key|token|secret|password|connectLink|redirectUrl|authorization/i.test(key)) continue
    out[key] = scrubForStorage(child)
  }
  return out
}

/** Assert a grants file payload has no Connect Link or api key strings. */
export function assertNoSecretsInGrants(text: string): void {
  if (CONNECT_LINK.test(text) || /["']ak_[A-Za-z0-9]+["']/.test(text)) {
    throw new Error('grants.json must not contain Connect Links or API keys')
  }
  CONNECT_LINK.lastIndex = 0
}
