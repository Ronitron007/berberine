#!/usr/bin/env node
/**
 * Spike `ui_sdk_spike.openui` (not a check): UI SDK as a kit extra next to the shell wrapper. A kit installs an extra
 * from npm into its own store, so its folder is not the folder of the copy of the app. This script makes that layout
 * with no network: it copies the @ui-sdk/core and @ui-sdk/react of the app (the same version) into a fake kit folder,
 * links react and react-dom of the app next to them, and stages a page whose library uses the shell Select and also
 * imports @ui-sdk/react/select itself, as a kit extra allows (kit.gates). It prints the folders of each package in
 * the build.
 * Usage: node tools/spike/ui-sdk-extra-copy.mjs <output folder>
 */
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildStaged, stageWith } from '../fixtures/chart-page.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SHELL = join(ROOT, 'deepwidgets/shell')
const KIT_PKG = join(ROOT, 'deepwidgets/widget-kit')
const TEMPLATE = join(ROOT, 'deepwidgets/mcp/widget/template')
if (process.argv[2] === undefined) throw new Error('usage: ui-sdk-extra-copy.mjs <output folder>')
mkdirSync(process.argv[2], { recursive: true })
const work = realpathSync(process.argv[2])

function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

// The fake kit: copies of the UI SDK of the app, and links to its React.
const kit = join(work, 'kit', 'node_modules')
for (const name of ['@ui-sdk/core', '@ui-sdk/react']) cpSync(folder(SHELL, name), join(kit, name), { recursive: true, dereference: true })
for (const name of ['react', 'react-dom']) symlinkSync(folder(KIT_PKG, name), join(kit, name), 'dir')

const page = join(work, 'src', 'page')
cpSync(join(TEMPLATE, 'page'), page, { recursive: true })
writeFileSync(join(page, 'child.tsx'), readFileSync(join(TEMPLATE, 'page', 'child.tsx'), 'utf8').replaceAll('__SLUG__', 'extra'))
writeFileSync(join(page, 'library.tsx'), `import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import { widgetLibrary } from '@deepwidgets/shell/library'

const Direct = defineComponent({
  name: 'Direct',
  description: 'A UI SDK Select from the kit extra.',
  props: z.object({ options: z.array(z.string()) }),
  component: ({ props }) => (
    <Select items={props.options}>
      <SelectTrigger><SelectValue /></SelectTrigger>
      <SelectContent>{props.options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
    </Select>
  ),
})

export const library = widgetLibrary.extend({ components: { add: [{ component: Direct, slots: ['Card.children'] }] } })
`)

const lang = folder(KIT_PKG, '@openuidev/react-lang')
const core = {
  'react': folder(KIT_PKG, 'react'), 'react-dom': folder(KIT_PKG, 'react-dom'), '@types/react': folder(KIT_PKG, '@types/react'),
  '@types/react-dom': folder(KIT_PKG, '@types/react-dom'), '@openuidev/react-lang': lang, 'zod': folder(lang, 'zod'),
  '@deepwidgets/widget-kit': realpathSync(KIT_PKG), '@deepwidgets/shell': realpathSync(SHELL),
}
const staging = join(work, 'staging')
mkdirSync(staging, { recursive: true })
stageWith(staging, join(work, 'src'), { core, extras: { '@ui-sdk/core': join(kit, '@ui-sdk/core'), '@ui-sdk/react': join(kit, '@ui-sdk/react') } })

const modules = new Set()
await buildStaged(ROOT, staging, join(work, 'out'), [{
  name: 'extra-copy-recorder',
  generateBundle(_options, bundle) {
    for (const item of Object.values(bundle)) if (item.type === 'chunk') for (const [id, info] of Object.entries(item.modules)) if (info.renderedLength > 0) modules.add(id)
  },
}])

const found = {}
for (const raw of modules) {
  const file = (raw.startsWith('\0') ? raw.slice(1) : raw).split('?')[0] ?? raw
  if (!isAbsolute(file) || !existsSync(file)) continue
  for (let dir = dirname(file); dirname(dir) !== dir; dir = dirname(dir)) {
    if (!existsSync(join(dir, 'package.json'))) continue
    const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    if (typeof json.name !== 'string') continue
    if (['react', 'react-dom', '@ui-sdk/core', '@ui-sdk/react'].includes(json.name)) {
      found[json.name] ??= new Set()
      found[json.name].add(`${String(json.version)} ${realpathSync(dir).replace(ROOT, '').replace(work, '<work>')}`)
    }
    break
  }
}
console.log(JSON.stringify(Object.fromEntries(Object.entries(found).map(([name, dirs]) => [name, [...dirs]])), null, 1))
