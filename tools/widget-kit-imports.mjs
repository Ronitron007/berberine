#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

const ROOT = resolve(import.meta.dirname, '..')
const CORE = join(ROOT, 'berberine', 'widget-kit', 'src')
const SHELL = [join(ROOT, 'berberine', 'shell', 'src'), join(ROOT, 'berberine', 'shell', 'scripts')]
const SHELL_ENTRY = join(ROOT, 'berberine', 'shell', 'src', 'main.tsx')
const KIT = '@berberine/widget-kit'

const CORE_PACKAGES = new Set(['react', 'react/jsx-runtime', 'react-dom/client', '@openuidev/react-lang'])

const inside = (dir, file) => file === dir || file.startsWith(dir + sep)

function specifiers(text) {
  return ts.preProcessFile(text, true, true).importedFiles.map((file) => file.fileName)
}

function coreProblems(file, text) {
  return specifiers(text).flatMap((spec) => {
    if (spec.startsWith('.')) {
      const target = resolve(dirname(file), spec)
      return inside(CORE, target) ? [] : [`core imports a file outside the core: ${spec}`]
    }
    return CORE_PACKAGES.has(spec) ? [] : [`core imports a package outside CORE_PACKAGES: ${spec}`]
  })
}

function shellProblems(file, text) {
  return specifiers(text).flatMap((spec) => {
    if (spec.startsWith('.')) {
      const target = resolve(dirname(file), spec)
      return inside(CORE, target) || inside(join(ROOT, 'berberine', 'widget-kit'), target)
        ? [`shell imports a core file by path: ${spec}`] : []
    }
    return spec.startsWith(`${KIT}/`) ? [`shell imports a core subpath: ${spec}`] : []
  })
}

function files(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(?:ts|tsx|mts|js|mjs|jsx)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
}

const selfTest = [
  coreProblems(join(CORE, 'index.tsx'), "import { widgetLibrary } from '../../shell/src/library.tsx'"),
  coreProblems(join(CORE, 'index.tsx'), "import { Button } from '@radix-ui/react-slot'"),
  shellProblems(SHELL_ENTRY, "import { openChannel } from '../../widget-kit/src/channel.ts'"),
]
if (selfTest.some((problems) => problems.length === 0)) {
  console.error('widget-kit-imports: the self-test did not find a bad import')
  process.exit(1)
}

const problems = []
for (const file of files(CORE)) {
  for (const problem of coreProblems(file, readFileSync(file, 'utf8'))) problems.push(`${relative(ROOT, file)}: ${problem}`)
}
for (const dir of SHELL) {
  for (const file of files(dir)) {
    for (const problem of shellProblems(file, readFileSync(file, 'utf8'))) problems.push(`${relative(ROOT, file)}: ${problem}`)
  }
}
if (!specifiers(readFileSync(SHELL_ENTRY, 'utf8')).includes(KIT)) problems.push(`${relative(ROOT, SHELL_ENTRY)}: does not import ${KIT}`)

if (problems.length > 0) {
  for (const problem of problems) console.error(`widget-kit-imports: ${problem}`)
  process.exit(1)
}
console.log(`widget-kit-imports: ok (${String(files(CORE).length)} core files, ${String(SHELL.flatMap(files).length)} shell files)`)
