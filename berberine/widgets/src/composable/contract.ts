const CONTRACT_LINE_MAX = 300

interface ContractDef {
  readonly about?: unknown
  readonly actions: readonly { readonly name: string, readonly description?: unknown }[]
}

export const contractLine = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' && value.length <= CONTRACT_LINE_MAX ? value : null

export function contractGaps(def: ContractDef): string[] {
  return [
    ...(contractLine(def.about) === null ? ['about'] : []),
    ...def.actions.filter((action) => contractLine(action.description) === null).map((action) => `${action.name}.description`),
  ]
}

export function checkContract(slug: string, def: ContractDef): void {
  const gaps = contractGaps(def)
  if (gaps.length > 0) throw new TypeError(`widgets: ${slug}: contract gap: ${gaps.join(', ')} must be one line of 1 to ${String(CONTRACT_LINE_MAX)} characters`)
}
