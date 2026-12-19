/**
 * The scan of "Scan at install" (spec `kit_matching`, S1-S5): after the install gates pass, it reads the `.tsx` files
 * under `page/` of a widget with the TypeScript parser and finds each element that a part of the widget kit could
 * replace. Only the `@match-rule` data of `dist/parts.json` decides a match, so no rule of a part lives here.
 *
 * The check is per element:
 * - A rule holds only for an element with a lowercase tag. An attribute that an expression or a later spread can set
 *   is unknown, and a condition on an unknown attribute does not hold. A missing `type` of an `<input>` is "text".
 * - An element of a match with `hasChild` owns the elements inside it that match those refs, and they give no hint,
 *   such as the textarea and the button of a composer.
 * - An element with the mark of the part that a hint would name gives no hint for it: `data-slot="<part>"`,
 *   `data-brne="<part>"`, or the name `<part>Variants` in an attribute. Such an element is a copy of the part.
 *
 * The scan never throws: when it can not run, `skipped` says why, and the install goes on.
 * @module @berberine/mcp/kit-scan
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import type { CompiledRule, ElementRef, PartsCatalog } from './kit-types.ts'

/** One kind of element and the part to use in its place, with each place as `file:line:column`. */
export interface KitHint { found: string; use: string; places: string[] }

export interface PageScanResult {
  hints: KitHint[]
  /** Why the scan did not run. */
  skipped?: string
  /** The parts that the page imports from `@berberine/shell/ui/`. */
  kitPartsImported: string[]
  /** The places of all hints, and each kind of element found, such as `<button>`. */
  rawControls: { count: number; kinds: string[] }
}

/** The scan skips a page with a `.tsx` file over this size. Other files, such as a large vendor `.js`, do not count. */
export const MAX_TSX_BYTES = 1_048_576

const KIT_IMPORT = /^@berberine\/shell\/ui\/([a-z0-9-]+?)(?:\.tsx)?$/u
const empty = (skipped?: string): PageScanResult => ({ hints: [], ...skipped === undefined ? {} : { skipped }, kitPartsImported: [], rawControls: { count: 0, kinds: [] } })

/** An attribute: its name as written, and its text when it is a literal. A bare name has the text "". */
interface Attr { name: string; text: string | undefined }

interface Element {
  node: ts.Node
  tag: string
  attrs: Map<string, Attr>
  spread: boolean
  /** The names in the attribute expressions, for the mark `<part>Variants`. */
  names: Set<string>
  parent: Element | undefined
  children: Element[]
}

/** The literal text of an attribute value, or undefined when an expression sets it. */
function literalOf(initializer: ts.JsxAttributeValue | undefined): string | undefined {
  if (initializer === undefined) return ''
  if (ts.isStringLiteral(initializer)) return initializer.text
  if (ts.isJsxExpression(initializer) && initializer.expression !== undefined) {
    const value = initializer.expression
    if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text
  }
  return undefined
}

/** The identifiers of an attribute value. JSX inside it is an element of its own, with its own names. */
function collectNames(node: ts.Node, names: Set<string>): void {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return
  if (ts.isIdentifier(node)) names.add(node.text)
  ts.forEachChild(node, (child) => { collectNames(child, names) })
}

function elementOf(node: ts.JsxElement | ts.JsxSelfClosingElement, source: ts.SourceFile, parent: Element | undefined): Element {
  const opening = ts.isJsxElement(node) ? node.openingElement : node
  const element: Element = { node, tag: opening.tagName.getText(source), attrs: new Map(), spread: false, names: new Set(), parent, children: [] }
  for (const property of opening.attributes.properties) {
    if (ts.isJsxSpreadAttribute(property)) {
      // A spread can set again each attribute before it.
      for (const attr of element.attrs.values()) attr.text = undefined
      element.spread = true
      continue
    }
    const name = property.name.getText(source)
    element.attrs.set(name.toLowerCase(), { name, text: literalOf(property.initializer) })
    if (property.initializer !== undefined) collectNames(property.initializer, element.names)
  }
  parent?.children.push(element)
  return element
}

/**
 * Each JSX element of a file in source order, with its parent and children. JSX in an attribute, such as
 * `render={<button />}`, is a tree of its own, with no parent: it is a child of no element around it.
 */
function elementsOf(source: ts.SourceFile): Element[] {
  const all: Element[] = []
  const visit = (node: ts.Node, parent: Element | undefined): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const element = elementOf(node, source, parent)
      all.push(element)
      const opening = ts.isJsxElement(node) ? node.openingElement : node
      visit(opening.attributes, undefined)
      if (ts.isJsxElement(node)) for (const child of node.children) visit(child, element)
      return
    }
    ts.forEachChild(node, (child) => { visit(child, parent) })
  }
  visit(source, undefined)
  return all
}

const UNKNOWN = Symbol('unknown')

/** The literal value of an attribute, undefined when it is missing, or UNKNOWN when an expression or a spread can set it. */
function valueOf(element: Element, name: string): string | undefined | typeof UNKNOWN {
  const attr = element.attrs.get(name.toLowerCase())
  if (attr !== undefined) return attr.text ?? UNKNOWN
  if (element.spread) return UNKNOWN
  return name === 'type' && element.tag === 'input' ? 'text' : undefined
}

function refMatches(element: Element, ref: ElementRef): boolean {
  return ref.kind === 'tag' ? element.tag === ref.value : valueOf(element, 'role') === ref.value
}

function* descendants(element: Element): Generator<Element> {
  for (const child of element.children) {
    yield child
    yield* descendants(child)
  }
}

function insideAny(element: Element, refs: ElementRef[]): boolean {
  for (let up = element.parent; up !== undefined; up = up.parent) if (refs.some((ref) => refMatches(up, ref))) return true
  return false
}

function attrsHold(element: Element, attr: NonNullable<CompiledRule['attr']>): boolean {
  if ((attr.present ?? []).some((name) => !element.attrs.has(name.toLowerCase()))) return false
  return (attr.absent ?? []).every((name) => !element.attrs.has(name.toLowerCase()) && !element.spread)
}

function typeHolds(element: Element, type: NonNullable<CompiledRule['type']>): boolean {
  const value = valueOf(element, 'type')
  if (value === UNKNOWN) return false
  if (type.allow !== undefined) return value !== undefined && type.allow.includes(value)
  return value === undefined || !(type.exclude ?? []).includes(value)
}

function ruleHolds(element: Element, rule: CompiledRule): boolean {
  if (!/^[a-z]/u.test(element.tag)) return false
  if (rule.tag !== undefined && element.tag !== rule.tag) return false
  if (rule.type !== undefined && !typeHolds(element, rule.type)) return false
  if (rule.role !== undefined) {
    const role = valueOf(element, 'role')
    if (typeof role !== 'string' || !rule.role.includes(role)) return false
  }
  if (rule.attr !== undefined && !attrsHold(element, rule.attr)) return false
  if (rule.hasChild !== undefined && !rule.hasChild.every((ref) => [...descendants(element)].some((one) => refMatches(one, ref)))) return false
  return rule.notInside === undefined || !insideAny(element, rule.notInside)
}

/** The element as a hint names it: its tag, and the attributes that the rule asks for, such as `<button aria-pressed>`. */
function foundOf(element: Element, rule: CompiledRule): string {
  const parts = [element.tag]
  if (rule.type?.allow !== undefined) parts.push(`type="${String(valueOf(element, 'type'))}"`)
  if (rule.role !== undefined) parts.push(`role="${String(valueOf(element, 'role'))}"`)
  for (const name of rule.attr?.present ?? []) parts.push(element.attrs.get(name.toLowerCase())?.name ?? name)
  return `<${parts.join(' ')}>`
}

/** True when the element carries the mark of a copy of the part. */
function isCopyOf(element: Element, part: string): boolean {
  const camel = part.replaceAll(/-([a-z0-9])/gu, (_all, letter: string) => letter.toUpperCase())
  return element.attrs.get('data-slot')?.text === part || element.attrs.get('data-brne')?.text === part || element.names.has(`${camel}Variants`)
}

interface Match { element: Element; part: string; rule: CompiledRule }

/** The matches of the elements of one file, with the elements that a container owns left out. */
function matchesOf(elements: Element[], catalog: PartsCatalog): Match[] {
  const metas = Object.values(catalog.meta)
  const matches: Match[] = []
  for (const element of elements) {
    for (const meta of metas) {
      const rule = meta.rules.find((one) => ruleHolds(element, one))
      if (rule !== undefined) matches.push({ element, part: meta.name, rule })
    }
  }
  const owned = new Set<Element>()
  for (const { element, rule } of matches) {
    for (const inner of descendants(element)) if ((rule.hasChild ?? []).some((ref) => refMatches(inner, ref))) owned.add(inner)
  }
  return matches.filter(({ element, part }) => !owned.has(element) && !isCopyOf(element, part))
}

/** The `.tsx` files under `page/`, sorted, with no `node_modules` and no folder whose name starts with a dot. */
async function pageFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  })
  const found: string[] = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(folder, entry.name)
    if (entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.')) found.push(...await pageFiles(path))
    if (entry.isFile() && entry.name.endsWith('.tsx')) found.push(path)
  }
  return found
}

function importsOf(source: ts.SourceFile): string[] {
  return source.statements.flatMap((statement) => {
    const specifier = ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) ? statement.moduleSpecifier : undefined
    const part = specifier !== undefined && ts.isStringLiteral(specifier) ? KIT_IMPORT.exec(specifier.text)?.[1] : undefined
    return part === undefined ? [] : [part]
  })
}

async function scan(widgetDir: string, loadCatalog: () => Promise<PartsCatalog>): Promise<PageScanResult> {
  const files = await pageFiles(join(widgetDir, 'page'))
  if (files.length === 0) return empty()
  const place = (file: string) => relative(widgetDir, file).split(sep).join('/')
  for (const file of files) {
    const { size } = await stat(file)
    if (size > MAX_TSX_BYTES) return empty(`${place(file)} has ${String(size)} bytes, over the limit of 1 MB`)
  }
  const catalog = await loadCatalog()
  const hints = new Map<string, KitHint>()
  const imported = new Set<string>()
  for (const file of files) {
    const source = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    for (const part of importsOf(source)) imported.add(part)
    for (const { element, part, rule } of matchesOf(elementsOf(source), catalog)) {
      const found = foundOf(element, rule)
      const use = `${part}.tsx`
      const { line, character } = source.getLineAndCharacterOfPosition(element.node.getStart(source))
      const hint = hints.get(`${found} ${use}`) ?? { found, use, places: [] }
      hint.places.push(`${place(file)}:${String(line + 1)}:${String(character + 1)}`)
      hints.set(`${found} ${use}`, hint)
    }
  }
  const all = [...hints.values()]
  const count = all.reduce((sum, hint) => sum + hint.places.length, 0)
  return { hints: all, kitPartsImported: [...imported].sort(), rawControls: { count, kinds: [...new Set(all.map((hint) => hint.found))].sort() } }
}

/** Scan the page of a widget folder. Any failure, also of `loadCatalog`, gives no hints and the reason in `skipped`. */
export async function scanWidgetPage(widgetDir: string, loadCatalog: () => Promise<PartsCatalog>): Promise<PageScanResult> {
  try {
    return await scan(widgetDir, loadCatalog)
  } catch (error) {
    return empty(`the kit scan failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}
