/**
 * Non-blocking TypeScript AST scanner for `page/*.tsx` files driven purely by compiled
 * `@match-rule` entries in `dist/parts.json`. Zero hardcoded per-part rules live here.
 * @module @berberine/mcp/kit-scan
 */
import { lstat, readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import type { CompiledRule, ElementSelector, PartsCatalog } from './kit-types.ts'

/** Maximum size in bytes allowed for any single `.tsx` page file before skipping the scan (`S4`). */
export const MAX_TSX_BYTES = 1_048_576

/** One grouped kit suggestion returned in top-level `kitHints` after the 7 install gates pass. */
export interface KitHint {
  found: string
  use: string
  places: string[]
}

/** Result of scanning a widget's `page/` directory. Never throws; unexpected errors set `skipped`. */
export interface PageScanResult {
  hints: KitHint[]
  skipped?: string
  kitPartsImported: string[]
  rawControls: { count: number; kinds: string[] }
}

interface AncestorFrame {
  tag: string
  role: string | undefined
  ownedDescendants: ElementSelector[]
}

interface RuleEntry {
  part: string
  rule: CompiledRule
}

type AttrValue = { kind: 'literal'; value: string } | { kind: 'boolean' } | { kind: 'dynamic' } | { kind: 'missing' }

interface ElementInfo {
  tag: string
  hasSpread: boolean
  attrs: Map<string, AttrValue>
  rawAttrTexts: string[]
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/')
}

function camelPartName(part: string): string {
  return part.replace(/-([a-z])/gu, (_, ch: string) => ch.toUpperCase())
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

async function collectTsxFiles(pageDir: string): Promise<{ files: string[]; oversized?: string }> {
  const files: string[] = []
  const queue = [pageDir]
  while (queue.length > 0) {
    const current = queue.pop()
    if (current === undefined) break
    const entries = await readdir(current, { withFileTypes: true })
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (entry.name === 'node_modules') continue
      const full = join(current, entry.name)
      const link = await lstat(full)
      if (link.isSymbolicLink()) continue
      if (link.isDirectory()) {
        queue.push(full)
      } else if (link.isFile() && entry.name.endsWith('.tsx')) {
        const info = await stat(full)
        if (info.size > MAX_TSX_BYTES) return { files: [], oversized: full }
        files.push(full)
      }
    }
  }
  return { files: files.sort() }
}

function readElementInfo(opening: ts.JsxOpeningLikeElement, source: ts.SourceFile): ElementInfo | undefined {
  if (!ts.isIdentifier(opening.tagName)) return undefined
  const tag = opening.tagName.text
  if (!/^[a-z][a-z0-9-]*$/u.test(tag)) return undefined
  const attrs = new Map<string, AttrValue>()
  const rawAttrTexts: string[] = []
  let hasSpread = false
  for (const prop of opening.attributes.properties) {
    if (ts.isJsxSpreadAttribute(prop)) {
      hasSpread = true
      continue
    }
    const name = ts.isIdentifier(prop.name) ? prop.name.text : prop.name.getText(source)
    rawAttrTexts.push(prop.getText(source))
    if (prop.initializer === undefined) {
      attrs.set(name, { kind: 'boolean' })
    } else if (ts.isStringLiteral(prop.initializer)) {
      attrs.set(name, { kind: 'literal', value: prop.initializer.text })
    } else if (ts.isJsxExpression(prop.initializer) && prop.initializer.expression !== undefined && ts.isStringLiteralLike(prop.initializer.expression)) {
      attrs.set(name, { kind: 'literal', value: prop.initializer.expression.text })
    } else {
      attrs.set(name, { kind: 'dynamic' })
    }
  }
  return { tag, hasSpread, attrs, rawAttrTexts }
}

function matchesSelector(info: ElementInfo, sel: ElementSelector): boolean {
  if (sel.kind === 'tag') return info.tag === sel.value
  const role = info.attrs.get('role')
  return role?.kind === 'literal' && role.value === sel.value
}

function hasDescendant(node: ts.JsxElement, sel: ElementSelector, source: ts.SourceFile): boolean {
  let found = false
  const visit = (child: ts.Node): void => {
    if (found) return
    if (ts.isFunctionDeclaration(child) || ts.isClassDeclaration(child)) return
    if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) {
      const opening = ts.isJsxElement(child) ? child.openingElement : child
      const info = readElementInfo(opening, source)
      if (info !== undefined && matchesSelector(info, sel)) {
        found = true
        return
      }
    }
    ts.forEachChild(child, visit)
  }
  for (const child of node.children) visit(child)
  return found
}

function isCopiedKitElement(info: ElementInfo, part: string): boolean {
  const slot = info.attrs.get('data-slot')
  if (slot?.kind === 'literal' && slot.value === part) return true
  const brne = info.attrs.get('data-brne')
  if (brne?.kind === 'literal' && brne.value === part) return true
  const variantToken = `${camelPartName(part)}Variants`
  return info.rawAttrTexts.some((text) => text.includes(variantToken))
}

function matchesTypeConstraint(info: ElementInfo, rule: CompiledRule): boolean {
  if (rule.type === undefined) return true
  const attr = info.attrs.get('type')
  if (attr?.kind === 'dynamic' || (attr === undefined && info.hasSpread)) return false
  const effective = attr === undefined
    ? (info.tag === 'input' ? 'text' : undefined)
    : (attr.kind === 'literal' ? attr.value.toLowerCase() : undefined)
  if (effective === undefined) return false
  if (rule.type.allow !== undefined && !rule.type.allow.includes(effective)) return false
  if (rule.type.exclude !== undefined && rule.type.exclude.includes(effective)) return false
  return true
}

function matchesAttrs(info: ElementInfo, rule: CompiledRule): boolean {
  if (rule.attr === undefined) return true
  for (const name of rule.attr.present ?? []) {
    if (!info.attrs.has(name)) return false
  }
  for (const name of rule.attr.absent ?? []) {
    if (info.attrs.has(name) || info.hasSpread) return false
  }
  return true
}

function matchesRule(
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  info: ElementInfo,
  rule: CompiledRule,
  ancestors: readonly AncestorFrame[],
  source: ts.SourceFile,
): boolean {
  if (rule.tag !== undefined && info.tag !== rule.tag) return false
  if (!matchesTypeConstraint(info, rule)) return false
  if (rule.role !== undefined) {
    const role = info.attrs.get('role')
    if (role?.kind !== 'literal' || !rule.role.includes(role.value)) return false
  }
  if (!matchesAttrs(info, rule)) return false
  for (const ban of rule.notInside ?? []) {
    const hit = ancestors.some((a) => (ban.kind === 'tag' ? a.tag === ban.value : a.role === ban.value))
    if (hit) return false
  }
  for (const need of rule.hasChild ?? []) {
    if (!ts.isJsxElement(node) || !hasDescendant(node, need, source)) return false
  }
  return true
}

function formatFoundLabel(info: ElementInfo, rule: CompiledRule): string {
  const parts = [info.tag]
  if (rule.type !== undefined) {
    const attr = info.attrs.get('type')
    if (attr?.kind === 'literal') parts.push(`type="${attr.value}"`)
  }
  if (rule.role !== undefined) {
    const role = info.attrs.get('role')
    if (role?.kind === 'literal') parts.push(`role="${role.value}"`)
  }
  for (const name of rule.attr?.present ?? []) parts.push(name)
  return `<${parts.join(' ')}>`
}

function extractKitImports(source: ts.SourceFile, imported: Set<string>): void {
  for (const stmt of source.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
    const match = /^@berberine\/shell\/ui\/([a-z0-9-]+)(?:\.tsx)?$/u.exec(stmt.moduleSpecifier.text)
    if (match?.[1] !== undefined) imported.add(match[1])
  }
}

function scanSourceFile(
  source: ts.SourceFile,
  relPath: string,
  rules: readonly RuleEntry[],
  groups: Map<string, KitHint>,
): void {
  const ancestors: AncestorFrame[] = []

  const visit = (node: ts.Node): void => {
    if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) {
      ts.forEachChild(node, visit)
      return
    }
    const opening = ts.isJsxElement(node) ? node.openingElement : node
    const info = readElementInfo(opening, source)
    if (info === undefined) {
      ts.forEachChild(node, visit)
      return
    }
    const silenced = ancestors.some((frame) => frame.ownedDescendants.some((sel) => matchesSelector(info, sel)))
    const ownedDescendants: ElementSelector[] = []
    if (!silenced) {
      for (const entry of rules) {
        if (isCopiedKitElement(info, entry.part)) continue
        if (!matchesRule(node, info, entry.rule, ancestors, source)) continue
        if (entry.rule.hasChild !== undefined) ownedDescendants.push(...entry.rule.hasChild)
        const found = formatFoundLabel(info, entry.rule)
        const use = `${entry.part}.tsx`
        const key = `${found}\0${use}`
        const { line, character } = source.getLineAndCharacterOfPosition(opening.getStart(source))
        const place = `${relPath}:${String(line + 1)}:${String(character + 1)}`
        const existing = groups.get(key)
        if (existing === undefined) groups.set(key, { found, use, places: [place] })
        else existing.places.push(place)
        break
      }
    }
    const roleAttr = info.attrs.get('role')
    const frame: AncestorFrame = {
      tag: info.tag,
      role: roleAttr?.kind === 'literal' ? roleAttr.value : undefined,
      ownedDescendants,
    }
    if (ts.isJsxElement(node)) {
      ancestors.push(frame)
      for (const child of node.children) visit(child)
      ancestors.pop()
    }
  }
  visit(source)
}

function compileRuleEntries(catalog: PartsCatalog): RuleEntry[] {
  const entries: RuleEntry[] = []
  for (const meta of Object.values(catalog.meta)) {
    for (const rule of meta.rules) entries.push({ part: meta.name, rule })
  }
  // Evaluate container / specific rules (with hasChild, role, or present attrs) before plain tag rules.
  const specificity = (r: CompiledRule): number =>
    (r.hasChild?.length ?? 0) * 8 + (r.role !== undefined ? 4 : 0) + (r.attr?.present?.length ?? 0) * 2 + (r.type?.allow !== undefined ? 2 : 0)
  entries.sort((a, b) => specificity(b.rule) - specificity(a.rule) || a.part.localeCompare(b.part))
  return entries
}

/**
 * Scan all `.tsx` files under `<widgetDir>/page/` using compiled rules from `dist/parts.json`.
 * Never throws; on missing catalog, oversized `.tsx` (>1 MB), or unexpected scan error, returns
 * `skipped` with an exact reason so `widget_install` / `widget_reload` always remain non-blocking.
 * @param widgetDir Absolute path to the widget's source folder.
 * @param loadCatalog Async loader returning the compiled `PartsCatalog`.
 * @returns Grouped hints, optional skip reason, imported kit part names, and raw control totals.
 */
export async function scanWidgetPage(
  widgetDir: string,
  loadCatalog: () => Promise<PartsCatalog>,
): Promise<PageScanResult> {
  const empty: PageScanResult = { hints: [], kitPartsImported: [], rawControls: { count: 0, kinds: [] } }
  try {
    const pageDir = join(widgetDir, 'page')
    let pageInfo: Awaited<ReturnType<typeof lstat>>
    try {
      pageInfo = await lstat(pageDir)
    } catch (error) {
      if (isEnoent(error)) return empty
      throw error
    }
    if (!pageInfo.isDirectory()) return empty
    const { files, oversized } = await collectTsxFiles(pageDir)
    if (oversized !== undefined) {
      return { ...empty, skipped: `${toPosix(relative(widgetDir, oversized))} exceeds the ${String(MAX_TSX_BYTES)} byte scan limit` }
    }
    if (files.length === 0) return empty
    const catalog = await loadCatalog()
    const rules = compileRuleEntries(catalog)
    const groups = new Map<string, KitHint>()
    const imported = new Set<string>()
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
      extractKitImports(source, imported)
      scanSourceFile(source, toPosix(relative(widgetDir, file)), rules, groups)
    }
    const hints = [...groups.values()].sort((a, b) => a.use.localeCompare(b.use) || a.found.localeCompare(b.found))
    const kinds = [...new Set(hints.map((h) => h.use))].sort()
    const count = hints.reduce((sum, h) => sum + h.places.length, 0)
    return { hints, kitPartsImported: [...imported].sort(), rawControls: { count, kinds } }
  } catch (error) {
    return { ...empty, skipped: `kit scan failed: ${error instanceof Error ? error.message : String(error)}` }
  }
}
