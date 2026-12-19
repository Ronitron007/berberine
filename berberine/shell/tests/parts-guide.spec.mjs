// @vitest-environment node
/**
 * The check of the list of the parts for agents (`kit_components.guide`). `scripts/parts.ts` makes it from `src/ui/`, and
 * the MCP tool `widget_guide` serves it. This spec runs the script on the parts, and on a folder with a part that says
 * nothing about itself, or that does not say how a program uses it (`kit_in_programs.check`).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const SHELL = fileURLToPath(new URL('../', import.meta.url))
const TSX = createRequire(import.meta.url).resolve('tsx/cli')
const folder = mkdtempSync(join(tmpdir(), 'berberine-parts-'))
afterAll(() => { rmSync(folder, { recursive: true, force: true }) })

/** Runs the script. Gives its exit status, its output, and the list. */
function run(...args) {
  const file = join(folder, 'parts.json')
  rmSync(file, { force: true })
  try {
    const out = execFileSync(process.execPath, [TSX, join(SHELL, 'scripts', 'parts.ts'), '--out', file, ...args], { cwd: SHELL, encoding: 'utf8', stdio: 'pipe' })
    return { status: 0, out, list: JSON.parse(readFileSync(file, 'utf8')) }
  } catch (error) {
    return { status: error.status ?? 1, out: `${String(error.stdout)}${String(error.stderr)}` }
  }
}

describe('the list of the parts', () => {
  it('has each part of src/ui/, with its props and one line that says what it is for', () => {
    const { status, out, list } = run()
    expect(status, out).toBe(0)
    const files = readdirSync(join(SHELL, 'src', 'ui')).filter((file) => file.endsWith('.tsx') && file !== 'closable-tabs-item.tsx').map((file) => file.slice(0, -4)).sort()
    expect(Object.keys(list.parts)).toEqual(files)
    for (const [index, line] of list.index.split('\n').entries()) expect(line).toMatch(new RegExp(`^- ${files[index]}\\.tsx(: [A-Za-z, ]+)?\\. [A-Z].*[.!?]$`, 'u'))
    expect(list.parts['stat']).toContain('/** What the number counts, such as "Steps". It takes one line. */\n    label: string;')
    expect(list.parts['button']).toMatch(/variant\?: .*"outline"/u)
    expect(JSON.stringify(list)).not.toContain('ToolbarItemContext')
    for (const [name, types] of Object.entries(list.parts)) expect(types.match(/@program /gu), name).toHaveLength(1)
    expect(list.parts['stat']).toContain('how it changed. @program Stat */')
    expect(list.index).not.toContain('@program')
  }, 60_000)

  it('is not made while a part says nothing about itself', () => {
    const ui = join(folder, 'ui')
    mkdirSync(ui)
    writeFileSync(join(ui, 'good-part.tsx'), '/** A good part. It has more to say. */\nexport interface GoodPartProps { label: string }\n/** A good\n * part, such as "e.g. this". It has more to say.\n * @program Stat, Badge */\nfunction GoodPart({ label }: GoodPartProps) { return label }\nexport { GoodPart }\n')
    writeFileSync(join(ui, 'piece.tsx'), '/** @internal */\nfunction Piece() { return null }\nexport { Piece }\n')
    const good = run('--ui', ui)
    expect(good.status, good.out).toBe(0)
    expect(good.list.index).toBe('- good-part.tsx: GoodPart. A good part, such as "e.g. this".')
    writeFileSync(join(ui, 'silent.tsx'), 'function Silent() { return null }\nexport { Silent }\n')
    const bad = run('--ui', ui)
    expect(bad.status).toBe(1)
    expect(bad.out).toContain('silent.tsx has no /** comment */')
    expect(bad.out).not.toContain('good-part.tsx')
    writeFileSync(join(ui, 'silent.tsx'), '/** It has a comment. @program Stat */\nexport function Silent() { return null }\n')
    const other = run('--ui', ui)
    expect(other.status).toBe(1)
    expect(other.out).toContain('silent.tsx gives no part')
    expect(other.out).not.toContain('piece.tsx')
  }, 60_000)

  it('is not made while a part does not say how a program uses it', () => {
    const ui = join(folder, 'programs')
    mkdirSync(ui)
    const part = (name, tag) => { writeFileSync(join(ui, `${name}.tsx`), `/** A part. ${tag} */\nfunction Part() { return null }\nexport { Part }\n`) }
    part('right-name', '@program Stat')
    part('right-none', '@program none: It holds a drawing.')
    part('right-later', '@program later: programs.controls')
    const good = run('--ui', ui)
    expect(good.status, good.out).toBe(0)
    part('no-tag', '')
    part('wrong-name', '@program Stat, Statt')
    part('no-reason', '@program none:')
    part('no-unit', '@program later: some day')
    part('landed-unit', '@program later: programs.facts')
    part('no-name', '@program')
    part('two-tags', '@program Stat @program Badge')
    const bad = run('--ui', ui)
    expect(bad.status).toBe(1)
    for (const line of [
      'no-tag.tsx has no tag @program.',
      'wrong-name.tsx has `@program Stat, Statt`, and the catalog has no entry "Statt".',
      'no-reason.tsx has `@program none` with no reason.',
      'no-unit.tsx has `@program later` with no unit of the plan',
      'landed-unit.tsx has `@program later` with no unit of the plan',
      'no-name.tsx has an empty tag @program.',
      'two-tags.tsx has more than one tag @program.',
      '@program none: <reason>',
    ]) expect(bad.out).toContain(line)
    expect(bad.out).not.toContain('right-')
  }, 60_000)
})
