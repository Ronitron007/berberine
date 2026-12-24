import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readProfileManifest, writeProfileBundles } from '@deepseek-ai/dsh-app-boot'

export const TEMPLATE_RECORD = 'berberine-template-bundles.json'

export const TEMPLATE_BEFORE_RECORD: readonly string[] = [
  '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@berberine/probe', '@berberine/trace', '@berberine/widgets',
  '@berberine/widget-sample', '@berberine/mcp', '@berberine/trim',
]

export function withTemplateBundles(
  bundles: readonly string[], template: readonly string[], names: readonly string[] = template,
): string[] {
  const result = [...bundles]
  template.forEach((name, index) => {
    if (!names.includes(name) || result.includes(name)) return
    const next = template.slice(index + 1).find(later => result.includes(later))
    if (next !== undefined) { result.splice(result.indexOf(next), 0, name); return }
    const previous = template.slice(0, index).findLast(earlier => result.includes(earlier))
    result.splice(previous === undefined ? result.length : result.lastIndexOf(previous) + 1, 0, name)
  })
  return result
}

function readRecord(profileDir: string): string[] | undefined {
  const path = join(profileDir, TEMPLATE_RECORD)
  if (!existsSync(path)) return undefined
  try {
    const value = JSON.parse(readFileSync(path, 'utf8')) as { bundles?: unknown }
    if (Array.isArray(value.bundles) && value.bundles.every(name => typeof name === 'string')) return value.bundles
  } catch { /* the warning below */ }
  console.warn(`berberine-profile: ${path} is not a list of bundles; the boot uses the baseline of a profile with no record`)
  return undefined
}

export function addTemplateBundles(profileDir: string, template: readonly string[]): string[] {
  const manifest = readProfileManifest('dsh', profileDir)
  const bundles = manifest.dsh?.profile?.bundles ?? []
  const record = readRecord(profileDir)
  const had = new Set(record ?? TEMPLATE_BEFORE_RECORD)
  const added = template.filter(name => !had.has(name) && !bundles.includes(name))
  if (added.length > 0) writeProfileBundles(profileDir, manifest, withTemplateBundles(bundles, template, added))
  const next = [...new Set([...had, ...template])]
  if (record === undefined || next.length !== record.length) {
    writeFileSync(join(profileDir, TEMPLATE_RECORD), `${JSON.stringify({ bundles: next }, undefined, 2)}\n`, { mode: 0o600 })
  }
  return added
}
