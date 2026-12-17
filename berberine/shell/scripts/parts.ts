/**
 * Write the parts of the widget kit for agents to `dist/parts.json` (`kit_components.guide`). The MCP tool `widget_guide`
 * serves this file: `index` is one line for each part, and `parts` holds the types of one part, as TypeScript writes them
 * from its source. Thus the guide always has each part, with the props that the page gates check.
 *
 * A part is a `.tsx` file of `src/ui/` with an export. `/** @internal *\/` on an export keeps it out of the guide. The
 * line of a part comes from the comment on the component with the name of the file, such as `ClosableTabs` in
 * closable-tabs.tsx, else on the first component, else from the first comment of the file. The build fails when a part
 * has none, and when a file that is not `@internal` gives no part.
 *
 * Run: tsx scripts/parts.ts [--ui <folder>] [--out <file>]
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import ts from 'typescript'

const SHELL = join(import.meta.dirname, '..')
const { values } = parseArgs({ options: { ui: { type: 'string', default: join(SHELL, 'src', 'ui') }, out: { type: 'string', default: join(SHELL, 'dist', 'parts.json') } } })
const folder = resolve(values.ui)

const config = ts.getParsedCommandLineOfConfigFile(join(SHELL, 'tsconfig.json'), {}, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (found) => { throw new Error(ts.flattenDiagnosticMessageText(found.messageText, '\n')) },
})
if (config === undefined) throw new Error('parts: no tsconfig.json')
const { tsBuildInfoFile: _, ...options } = config.options
const files = readdirSync(folder).filter((file) => file.endsWith('.tsx')).sort().map((file) => join(folder, file))
const program = ts.createProgram(files, {
  ...options, composite: false, incremental: false, declaration: true, declarationMap: false, emitDeclarationOnly: true, noEmit: false, stripInternal: true, rootDir: dirname(folder), outDir: '/parts',
})

/** The first sentence of a comment, on one line. A sentence goes on after "e.g. this". */
const sentence = (comment: string) => /^.*?[.!?](?= [A-Z`"]|$)/u.exec(comment.replaceAll(/\s+/gu, ' ').trim())?.[0]

/** The comment on the component with the name of the file, else on the first component, else the first comment of the file. */
function purposeOf(source: ts.SourceFile, name: string): string | undefined {
  const pascal = name.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('')
  const components = source.statements.filter((one) => ts.isFunctionDeclaration(one) && /^[A-Z]/u.test(one.name?.text ?? ''))
  const component = components.find((one) => ts.isFunctionDeclaration(one) && one.name?.text === pascal) ?? components[0]
  const docs = ts.getJSDocCommentsAndTags(component ?? source.statements[0] ?? source).filter(ts.isJSDoc)
  const text = ts.getTextOfJSDocComment(docs.at(-1)?.comment)
  return text === undefined ? undefined : sentence(text)
}

const index: string[] = []
const parts: Record<string, string> = {}
const missing: string[] = []
const empty: string[] = []
for (const file of files) {
  const source = program.getSourceFile(file)
  if (source === undefined) throw new Error(`parts: ${file} is not in the program`)
  let types = ''
  program.emit(source, (_name, text) => { types = text }, undefined, true)
  // TypeScript takes the types of an `@internal` export away, and leaves its name in the list of exports.
  types = types.replace(/^export \{([^}]*)\};$/mu, (_list, names: string) => {
    const left = names.split(',').map((one) => one.trim()).filter((one) => new RegExp(`^(?:export )?declare \\w+ ${one}\\b`, 'mu').test(types))
    return left.length === 0 ? '' : `export { ${left.join(', ')} };`
  })
  const exported = (/^export \{(.*)\};$/mu.exec(types)?.[1] ?? '').split(',').map((one) => one.trim()).filter((one) => /^[A-Z]/u.test(one))
  if (exported.length === 0 && !types.includes('export * from')) {
    if (!source.text.includes('@internal')) empty.push(basename(file))
    continue
  }
  const name = basename(file, '.tsx')
  const purpose = purposeOf(source, name)
  if (purpose === undefined) missing.push(basename(file))
  index.push(`- ${name}.tsx${exported.length === 0 ? '' : `: ${exported.join(', ')}`}. ${purpose ?? ''}`)
  parts[name] = types.trim()
}
if (missing.length > 0) {
  console.error(`parts: ${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} no /** comment */ that says what the part is for. Write one on the component, as a sentence with a full stop.`)
}
if (empty.length > 0) {
  console.error(`parts: ${empty.join(', ')} ${empty.length === 1 ? 'gives' : 'give'} no part. End the file with \`export { Name }\`, or mark its exports @internal.`)
}
if (missing.length + empty.length > 0) process.exit(1)

mkdirSync(dirname(resolve(values.out)), { recursive: true })
writeFileSync(values.out, `${JSON.stringify({ index: index.join('\n'), parts }, null, 2)}\n`)
console.log(`parts: wrote ${values.out} (${String(index.length)} parts, an index of ${String(index.join('\n').length)} characters)`)
