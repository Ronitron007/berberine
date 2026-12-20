/**
 * Write the icon data of the programs (`kit_in_programs.rules.icons`) to `src/program/icon-data.json`: each icon of
 * `lucide-react`, by its Lucide name, as the shapes of its SVG. The names are `iconNames` of `lucide-react/dynamic`, the
 * names that `window.icon` takes. An icon with the same shapes as an icon before it gives the name of that icon.
 *
 * The entry `Icon`, and `icon` of `Avatar`, `Empty`, and `Message`, load this file in one lazy chunk, so a page with no icon
 * does not load it. `lucide-react/dynamic` gives a chunk for each icon, about 1,900 files in each page build.
 *
 * The shell build runs this script first. The output is in git, as `src/skins.json` is, so a spec, Storybook, and a page
 * build work before a shell build. `tests/program-entries.spec.mjs` runs this script into a temporary file and compares it
 * with the file in git, so a new `lucide-react` with no new run fails.
 *
 * Run: tsx scripts/icons.ts [--out <file>]
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import type { IconNode } from 'lucide-react'

const SHELL = join(import.meta.dirname, '..')
const { values } = parseArgs({ options: { out: { type: 'string', default: join(SHELL, 'src', 'program', 'icon-data.json') } } })

const require = createRequire(join(SHELL, 'package.json'))
// The package has no `exports`, so Node needs the file of the module.
const dynamic = (await import(pathToFileURL(require.resolve('lucide-react/dynamic.mjs')).href)) as {
  iconNames: string[], dynamicIconImports: Record<string, () => Promise<{ __iconNode: IconNode }>>
}

/** The shapes of each icon module, and the first name that gave them. */
const seen = new Map<IconNode, string>()
const lines: string[] = []
for (const name of [...dynamic.iconNames].sort()) {
  const load = dynamic.dynamicIconImports[name]
  if (load === undefined) throw new Error(`icons: lucide-react has no import for "${name}"`)
  const { __iconNode: shapes } = await load()
  const first = seen.get(shapes)
  if (first === undefined) seen.set(shapes, name)
  // React takes the key of each shape from its own place: the keys of lucide-react are hashes of the shapes.
  const data = first ?? shapes.map(([tag, { key: _, ...attributes }]) => [tag, attributes])
  lines.push(`${JSON.stringify(name)}:${JSON.stringify(data)}`)
}

const out = resolve(values.out)
writeFileSync(out, `{\n${lines.join(',\n')}\n}\n`)
console.log(`icons: wrote ${out} (${String(lines.length)} icons, ${String(lines.length - seen.size)} of them with the shapes of another name)`)
