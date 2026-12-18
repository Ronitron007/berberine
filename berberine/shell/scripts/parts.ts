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
 * That comment also has the tag `@program` (`kit_in_programs.check`), so no part stays out of the programs by accident:
 * - `@program Avatar` names the entry of the catalog that shows the part. More than one name has a comma between.
 * - `@program none: <reason>` says why the part has no entry.
 * - `@program later: <unit>` names the unit of docs/plans/kit-in-programs.md that adds the entry.
 * The build fails when a part has no such tag, when the catalog has no entry of that name, and when the reason or the unit is
 * missing.
 *
 * The comment also says how Kit Matching finds the part (spec `kit_matching`), each tag on a line of its own:
 * - `@match-words audio scrubber, media player` gives the other words of an agent for the part, with a comma between.
 * - `@match-rule tag=input + type=range` gives one rule that finds a control made by hand that the part can replace. A part
 *   can have more than one. The conditions are `tag=<name>`, `type=<v,...>` or `type=!<v,...>`, `role=<v,...>`,
 *   `attr=<name>` or `attr=!<name>`, `hasChild=<tag or role:x>`, and `notInside=<tag or role:x,...>`.
 * - `@match-none <reason>` says why no rule can find the part.
 * The build fails when a part has no words, has neither a rule nor `@match-none`, has both, or has a rule that does not parse.
 * `meta` of the list holds this data, and `parts` holds the types without these lines.
 *
 * Run: tsx scripts/parts.ts [--ui <folder>] [--out <file>]
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import ts from 'typescript'
// The types of the match data have one home, the reader of parts.json. Only the types come from there.
import type { CompiledRule, ElementRef, PartMeta } from '../../mcp/src/kit-types.ts'
import { widgetLibrary } from '../src/library.tsx'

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
function commentOf(source: ts.SourceFile, name: string): ts.JSDoc | undefined {
  const pascal = name.split('-').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('')
  const components = source.statements.filter((one) => ts.isFunctionDeclaration(one) && /^[A-Z]/u.test(one.name?.text ?? ''))
  const component = components.find((one) => ts.isFunctionDeclaration(one) && one.name?.text === pascal) ?? components[0]
  return ts.getJSDocCommentsAndTags(component ?? source.statements[0] ?? source).filter(ts.isJSDoc).at(-1)
}

/** The units that add the entries of the parts with no entry yet (`kit_in_programs.plan.units`). */
const UNITS = ['programs.facts', 'programs.controls', 'programs.frame']

/** What is wrong with the tag `@program` of a comment (`kit_in_programs.check`), or undefined. */
function programProblem(comment: ts.JSDoc | undefined): string | undefined {
  const tags = (comment?.tags ?? []).filter((tag) => tag.tagName.text === 'program')
  if (tags.length !== 1) return tags.length === 0 ? 'has no tag @program' : 'has more than one tag @program'
  const text = (ts.getTextOfJSDocComment(tags[0]?.comment) ?? '').trim()
  const [, form, rest = ''] = /^(none|later)\b:?\s*(.*)$/su.exec(text) ?? []
  if (form === 'none') return rest === '' ? 'has `@program none` with no reason' : undefined
  if (form === 'later') return UNITS.includes(rest) ? undefined : `has \`@program later\` with no unit of the plan (${UNITS.join(', ')})`
  if (text === '') return 'has an empty tag @program'
  const unknown = text.split(',').map((one) => one.trim()).filter((one) => !Object.hasOwn(widgetLibrary.components, one))
  return unknown.length === 0 ? undefined : `has \`@program ${text}\`, and the catalog has no entry ${unknown.map((one) => `"${one}"`).join(', ')}`
}

const textOf = (tag: ts.JSDocTag) => (ts.getTextOfJSDocComment(tag.comment) ?? '').replaceAll(/\s+/gu, ' ').trim()
const listOf = (text: string) => text.split(',').map((one) => one.trim())
const NAME = /^[a-z][a-z0-9-]*$/u
/** A JSX attribute name, such as `aria-pressed` or `contentEditable`. */
const ATTR = /^[a-zA-Z][\w-]*$/u
const refOf = (text: string): ElementRef | undefined => {
  const ref: ElementRef = text.startsWith('role:') ? { kind: 'role', value: text.slice(5) } : { kind: 'tag', value: text }
  return NAME.test(ref.value) ? ref : undefined
}

/** One condition of a `@match-rule`, added to `rule`, or what is wrong with it. tag=, type=, and role= come at most once. */
function addCondition(rule: CompiledRule, condition: string): string | undefined {
  const [, key = '', not = '', value = ''] = /^(\w+)=(!?)(\S*)$/u.exec(condition) ?? []
  const list = listOf(value)
  if ((key === 'tag' || key === 'type' || key === 'role') && rule[key] !== undefined) return 'repeats tag=, type=, or role=, which a rule has at most once'
  const names = list.every((one) => NAME.test(one))
  const refs = list.map(refOf).filter((one) => one !== undefined)
  if (key === 'tag' && not === '' && list.length === 1 && names) rule.tag = value
  else if (key === 'type' && names) rule.type = not === '' ? { allow: list } : { exclude: list }
  else if (key === 'role' && not === '' && names) rule.role = list
  else if (key === 'attr' && list.length === 1 && ATTR.test(value)) {
    const side = not === '' ? 'present' : 'absent'
    rule.attr = { ...rule.attr, [side]: [...rule.attr?.[side] ?? [], value] }
  } else if (key === 'hasChild' && not === '' && list.length === 1 && refs.length === 1) rule.hasChild = [...rule.hasChild ?? [], ...refs]
  else if (key === 'notInside' && not === '' && refs.length === list.length) rule.notInside = [...rule.notInside ?? [], ...refs]
  else return 'is not one of tag=, type=, role=, attr=, hasChild=, notInside= with valid names, such as `tag=input`, `attr=!aria-pressed`, or `notInside=role:group,form`'
  return undefined
}

/** One `@match-rule`, compiled, or what is wrong with it. */
function ruleOf(text: string): CompiledRule | string {
  const rule: CompiledRule = {}
  for (const condition of text.split('+').map((one) => one.trim())) {
    const problem = addCondition(rule, condition)
    if (problem !== undefined) return `has \`@match-rule ${text}\`, and \`${condition}\` ${problem}`
  }
  return rule
}

/** The match data of a comment (`kit_matching`), or what is wrong with it. */
function matchOf(comment: ts.JSDoc | undefined): Pick<PartMeta, 'matchWords' | 'rules' | 'matchNone'> | string {
  const tags = comment?.tags ?? []
  const words = tags.filter((tag) => tag.tagName.text === 'match-words').map(textOf)
  const rules = tags.filter((tag) => tag.tagName.text === 'match-rule').map((tag) => ruleOf(textOf(tag)))
  const none = tags.filter((tag) => tag.tagName.text === 'match-none').map(textOf)
  if (words.length !== 1 || words[0] === '') return words.length > 1 ? 'has more than one tag @match-words' : 'has no words in a tag @match-words'
  const problem = rules.find((rule) => typeof rule === 'string')
  if (problem !== undefined) return problem
  if (rules.length > 0 && none.length > 0) return 'has both @match-rule and @match-none'
  if (rules.length === 0 && (none.length !== 1 || none[0] === '')) return none.length === 0 ? 'has neither @match-rule nor @match-none' : 'has `@match-none` with no reason, or more than one'
  const matchWords = listOf(words[0] ?? '')
  if (matchWords.includes('')) return 'has an empty word in @match-words'
  return none[0] === undefined ? { matchWords, rules: rules.filter((rule) => typeof rule !== 'string') } : { matchWords, rules: [], matchNone: none[0] }
}

/** The entries of `@program <Name>, ...` with their signatures. `none:` and `later:` give no entry. */
function programOf(comment: ts.JSDoc | undefined, signatures: ReadonlyMap<string, string>): PartMeta['program'] {
  const tag = comment?.tags?.find((one) => one.tagName.text === 'program')
  const text = tag === undefined ? '' : textOf(tag)
  if (text === '' || /^(?:none|later)\b/u.test(text)) return []
  return listOf(text).map((entry) => {
    const signature = signatures.get(entry)
    if (signature === undefined) throw new Error(`parts: the guide of the program language has no line for the entry ${entry}`)
    return { entry, signature }
  })
}

/** The types without the tags `@match-*` and their wrapped lines, which only Kit Matching reads. */
const withoutMatchTags = (types: string) => types.replaceAll(/^[ \t]*\*[ \t]*@match-(?:words|rule|none)\b.*\n(?:[ \t]*\*(?![ \t]*@|\/).*\n)*/gmu, '')

/** The signature of each entry of the catalog, as the guide of the program language writes it, such as `Stat(label: string)`. */
const signatures = new Map(widgetLibrary.prompt().split('\n').flatMap((line) => {
  const found = /^([A-Z]\w*)\(.*?\)(?= — |$)/u.exec(line)
  return found?.[1] === undefined ? [] : [[found[1], found[0]] as const]
}))

const index: string[] = []
const parts: Record<string, string> = {}
const meta: Record<string, PartMeta> = {}
const unmatched: string[] = []
const missing: string[] = []
const empty: string[] = []
const untagged: string[] = []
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
  const comment = commentOf(source, name)
  const purpose = sentence(ts.getTextOfJSDocComment(comment?.comment) ?? '')
  if (purpose === undefined) missing.push(basename(file))
  const problem = programProblem(comment)
  if (problem !== undefined) untagged.push(`${basename(file)} ${problem}`)
  index.push(`- ${name}.tsx${exported.length === 0 ? '' : `: ${exported.join(', ')}`}. ${purpose ?? ''}`)
  parts[name] = withoutMatchTags(types.trim())
  const match = matchOf(comment)
  if (typeof match === 'string') unmatched.push(`${basename(file)} ${match}`)
  else meta[name] = { name, exports: exported, purpose: purpose ?? '', ...match, program: problem === undefined ? programOf(comment, signatures) : [] }
}
if (missing.length > 0) {
  console.error(`parts: ${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} no /** comment */ that says what the part is for. Write one on the component, as a sentence with a full stop.`)
}
if (empty.length > 0) {
  console.error(`parts: ${empty.join(', ')} ${empty.length === 1 ? 'gives' : 'give'} no part. End the file with \`export { Name }\`, or mark its exports @internal.`)
}
if (untagged.length > 0) {
  console.error([
    ...untagged.map((one) => `parts: ${one}.`),
    'parts: A program must be able to use each part by name. In the comment of the component, write one of these:',
    '  @program Avatar           the name of its entry in src/program/entries.ts. Add the entry there first.',
    '  @program none: <reason>   why a program can not use the part.',
    '  @program later: <unit>    the unit of docs/plans/kit-in-programs.md that adds the entry.',
  ].join('\n'))
}
if (unmatched.length > 0) {
  console.error([
    ...unmatched.map((one) => `parts: ${one}.`),
    'parts: Kit Matching must know each part. In the comment of the component, each on a line of its own, write:',
    '  @match-words <words>      the other words of an agent for the part, with a comma between.',
    '  @match-rule <conditions>  one rule, such as `tag=input + type=range`, or else:',
    '  @match-none <reason>      why no rule can find the part.',
  ].join('\n'))
}
if (missing.length + empty.length + untagged.length + unmatched.length > 0) process.exit(1)

mkdirSync(dirname(resolve(values.out)), { recursive: true })
writeFileSync(values.out, `${JSON.stringify({ index: index.join('\n'), parts, meta }, null, 2)}\n`)
console.log(`parts: wrote ${values.out} (${String(index.length)} parts, an index of ${String(index.join('\n').length)} characters)`)
