function lacksJsonForm(value: unknown): boolean {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') return true
  const custom = typeof value === 'object' && value !== null && 'toJSON' in value
  return custom && (JSON.stringify(value) as string | undefined) === undefined
}

export function assertStorable(value: unknown): void {
  if (!lacksJsonForm(value)) return
  const kind = value === undefined ? 'undefined' : `a ${typeof value} with no JSON form`
  throw new TypeError(`widgets: the state must be a JSON value, and this one is ${kind}; nothing was saved. Return the full new state`)
}

export const storableResult = (value: unknown): unknown => lacksJsonForm(value) ? null : value

function lostKind(value: unknown): string | undefined {
  switch (typeof value) {
    case 'undefined': case 'function': case 'symbol': case 'bigint': return typeof value
    case 'number': return Number.isFinite(value) ? undefined : String(value)
    case 'object': break
    default: return undefined
  }
  if (value === null || Array.isArray(value)) return undefined
  const proto = Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null
  return proto === null || Object.getPrototypeOf(proto) === null ? undefined : proto.constructor?.name ?? 'object'
}

export function jsonLoss(value: unknown, path = 'state', above: readonly object[] = []): string | undefined {
  const kind = lostKind(value)
  if (kind !== undefined) return `${path} is ${kind}`
  if (typeof value !== 'object' || value === null) return undefined
  if (above.includes(value)) return `${path} is a loop`
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined && !Array.isArray(value)) continue
    const loss = jsonLoss(item, `${path}.${key}`, [...above, value])
    if (loss !== undefined) return loss
  }
  return undefined
}
