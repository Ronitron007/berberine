/**
 * Write `icon-names.json` from `iconNames` of `lucide-react/dynamic` (spec `dock`, part `dock.look.names`). The test run
 * gate checks each Lucide name of `window.icon` against that list, because its child process has no `lucide-react`.
 * `iconNames` is `Object.keys` of `dynamicIconImports`, so this script reads the keys of that module of the `lucide-react`
 * of the shell, sorts them, and writes one name on each line. The shell spec `tests/icon-names.spec.mjs` fails when the
 * list differs from `iconNames`, for example after a change of `lucide-react`. Then run this script again.
 * Run: node berberine/mcp/src/icon-names.mjs
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const shell = fileURLToPath(new URL('../../shell/package.json', import.meta.url))
const imports = createRequire(shell).resolve('lucide-react/dynamicIconImports.mjs')
const { default: dynamicIconImports } = await import(pathToFileURL(imports).href)
const names = Object.keys(dynamicIconImports).sort()
const out = fileURLToPath(new URL('icon-names.json', import.meta.url))
writeFileSync(out, `${JSON.stringify(names, null, 2)}\n`)
console.log(`icon-names: wrote ${String(names.length)} names to ${out}`)
