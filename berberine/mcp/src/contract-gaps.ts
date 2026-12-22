/**
 * The contract gaps of an older widget at a gate (`contract.existing`): a missing `about` or `description`, and a result
 * type that the output gate refuses.
 * @module @berberine/mcp/contract-gaps
 */

/** An agent fixes a gap, so its install refuses it. The operator can not, so the Reload of the panel only warns. */
export type GapRule = 'refuse' | 'warn'

/** The text of `widget.d.ts` with no author line required. */
export function optionalLines(types: string): string {
  return ['about', 'description'].reduce((text, field) => {
    const line = `    ${field}: string\n`
    if (text.split(line).length !== 2) throw new Error(`widget.d.ts does not have the line ${JSON.stringify(line)} one time`)
    return text.replace(line, `    ${field}?: string\n`)
  }, types)
}
