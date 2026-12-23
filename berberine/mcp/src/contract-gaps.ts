export type GapRule = 'refuse' | 'warn'

export function optionalLines(types: string): string {
  return ['about', 'description'].reduce((text, field) => {
    const line = `    ${field}: string\n`
    if (text.split(line).length !== 2) throw new Error(`widget.d.ts does not have the line ${JSON.stringify(line)} one time`)
    return text.replace(line, `    ${field}?: string\n`)
  }, types)
}
