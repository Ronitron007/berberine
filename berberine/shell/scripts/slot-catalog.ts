import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { slotLibrary } from '../src/slot/library.ts'
import { slotParts, slotPorts } from '../src/slot/parts.ts'

const ROOT = 'Card'

const { values } = parseArgs({ options: { out: { type: 'string', default: join(import.meta.dirname, '..', 'dist', 'slot-catalog.json') } } })

function langCoreVersion(): string {
  const reactLang = createRequire(import.meta.url).resolve('@openuidev/react-lang')
  let folder = dirname(createRequire(reactLang).resolve('@openuidev/lang-core'))
  while (folder !== dirname(folder)) {
    const file = join(folder, 'package.json')
    if (existsSync(file)) {
      const found: unknown = JSON.parse(readFileSync(file, 'utf8'))
      if (typeof found === 'object' && found !== null && 'name' in found && found.name === '@openuidev/lang-core' && 'version' in found && typeof found.version === 'string') return found.version
    }
    folder = dirname(folder)
  }
  throw new Error('slot-catalog: no package.json of @openuidev/lang-core above the lang-core of react-lang')
}

function partsGuide(): string {
  const spec = slotLibrary.toSpec().components
  const lines = Object.keys(slotParts).map((name) => {
    const one = spec[name]
    if (one === undefined) throw new Error(`slot-catalog: the library has no signature of ${name}`)
    return `- ${one.signature}: ${one.description ?? ''}`
  })
  const normal = Object.keys(slotLibrary.components).filter((name) => !Object.hasOwn(slotParts, name))
  return [
    'Each control names a port by its id. An argument with ? can be left out.',
    ...lines,
    `- The normal parts work too: ${normal.join(', ')}.`,
  ].join('\n')
}

if (slotLibrary.root !== ROOT) throw new Error(`slot-catalog: the root of the slot library is ${String(slotLibrary.root)}, not ${ROOT}`)
const schema = slotLibrary.toJSONSchema()
const lost = Object.keys(slotParts).filter((name) => schema.$defs?.[name] === undefined)
if (lost.length > 0) throw new Error(`slot-catalog: the schema has no ${lost.join(', ')}`)

const catalog = { langCore: langCoreVersion(), root: ROOT, schema, ports: slotPorts, partsGuide: partsGuide() }
const out = resolve(values.out)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${JSON.stringify(catalog, null, 2)}\n`)
console.log(`slot-catalog: wrote ${out} (lang-core ${catalog.langCore}, ${String(Object.keys(slotParts).length)} slot parts)`)
