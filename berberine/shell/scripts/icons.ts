import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import type { IconNode } from 'lucide-react'

const SHELL = join(import.meta.dirname, '..')
const { values } = parseArgs({ options: { out: { type: 'string', default: join(SHELL, 'src', 'program', 'icon-data.json') } } })

const require = createRequire(join(SHELL, 'package.json'))
const dynamic = (await import(pathToFileURL(require.resolve('lucide-react/dynamic.mjs')).href)) as {
  iconNames: string[], dynamicIconImports: Record<string, () => Promise<{ __iconNode: IconNode }>>
}

const seen = new Map<IconNode, string>()
const lines: string[] = []
for (const name of [...dynamic.iconNames].sort()) {
  const load = dynamic.dynamicIconImports[name]
  if (load === undefined) throw new Error(`icons: lucide-react has no import for "${name}"`)
  const { __iconNode: shapes } = await load()
  const first = seen.get(shapes)
  if (first === undefined) seen.set(shapes, name)
  const data = first ?? shapes.map(([tag, { key: _, ...attributes }]) => [tag, attributes])
  lines.push(`${JSON.stringify(name)}:${JSON.stringify(data)}`)
}

const out = resolve(values.out)
writeFileSync(out, `{\n${lines.join(',\n')}\n}\n`)
console.log(`icons: wrote ${out} (${String(lines.length)} icons, ${String(lines.length - seen.size)} of them with the shapes of another name)`)
