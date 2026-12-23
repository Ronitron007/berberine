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
