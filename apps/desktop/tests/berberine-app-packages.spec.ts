import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { installedPackages, traceImports } from '../../../scripts/berberine-app-packages.mjs'

let parent = ''
let runtime = ''

function write(root: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    const file = join(root, 'node_modules', path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
}

const trace = (name: string) => traceImports(runtime, [join(runtime, 'node_modules', name, 'index.js')], 'node')

beforeEach(() => {
  parent = realpathSync(mkdtempSync(join(tmpdir(), 'berberine-app-packages-')))
  runtime = join(parent, 'runtime')
})

afterEach(() => rm(parent, { recursive: true, force: true }))

it('follows import, require, and import() inside the runtime', async () => {
  write(runtime, {
    'app/index.js': "import 'one'; const two = require('two'); import('@scope/three'); import 'node:fs'",
    'one/index.js': "import 'four'", 'two/index.js': '', '@scope/three/index.js': '', 'four/index.js': '', 'five/index.js': '',
  })
  expect([...await trace('app')].sort()).toEqual(['@scope/three', 'app', 'four', 'one', 'two'])
})

it('names an imported package that the runtime does not have', async () => {
  write(runtime, { 'app/index.js': "import 'gone/part.js'" })
  expect([...await trace('app')].sort()).toEqual(['app', 'gone'])
})

it('does not follow a package into a parent folder of the runtime', async () => {
  write(runtime, { 'app/index.js': "import 'gone'" })
  write(parent, { 'gone/index.js': "import 'outside'", 'outside/index.js': '' })
  expect([...await trace('app')].sort()).toEqual(['app', 'gone'])
})

it('names the package of a style sheet import', async () => {
  write(runtime, { 'app/index.js': "import './page.css'", 'app/page.css': "@import 'gone/theme.css';" })
  expect([...await trace('app')].sort()).toEqual(['app', 'gone'])
})

it('lists scoped and nested packages, and no loose file', () => {
  write(runtime, { '@scope/one/package.json': '{}', '@scope/.DS_Store': '', '@scope/.cache/data': '', 'two/node_modules/three/package.json': '{}' })
  expect([...installedPackages(join(runtime, 'node_modules')).keys()].sort()).toEqual(['@scope/one', 'three', 'two'])
})
