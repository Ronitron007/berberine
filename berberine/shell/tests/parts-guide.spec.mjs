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
const STAT_PROGRAM = [{
  entry: 'Stat',
  signature: 'Stat(label: string, value: string | number, note?: string, unit?: string, change?: string, tone?: "default" | "success" | "warning" | "destructive", size?: "default" | "lg" | "hero")',
}]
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
    expect(list.parts['stat']).toMatch(/how it changed\.\s+(?:\* )?@program Stat/u)
    expect(list.index).not.toContain('@program')
    // Kit Matching (`kit_matching`): each part has match data, and the types that agents read have no tag of it.
    expect(JSON.stringify(list.parts)).not.toContain('@match-')
    expect(Object.keys(list.meta)).toEqual(files)
    for (const one of Object.values(list.meta)) {
      expect(one.matchWords.length, one.name).toBeGreaterThan(0)
      expect(one.rules.length > 0 !== (one.matchNone !== undefined), one.name).toBe(true)
    }
    expect(list.meta['stat'].program).toEqual(STAT_PROGRAM)
  }, 60_000)

  it('is not made while a part says nothing about itself', () => {
    const ui = join(folder, 'ui')
    mkdirSync(ui)
    writeFileSync(join(ui, 'good-part.tsx'), '/** A good part. It has more to say. */\nexport interface GoodPartProps { label: string }\n/** A good\n * part, such as "e.g. this". It has more to say.\n * @match-words good part\n * @match-none a fixture\n * @program Stat, Badge */\nfunction GoodPart({ label }: GoodPartProps) { return label }\nexport { GoodPart }\n')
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
    const part = (name, tag) => { writeFileSync(join(ui, `${name}.tsx`), `/** A part.\n * @match-words part\n * @match-none a fixture\n * ${tag} */\nfunction Part() { return null }\nexport { Part }\n`) }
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
  it('compiles the match data of a part, and is not made while it is wrong', () => {
    const ui = join(folder, 'match')
    mkdirSync(ui)
    const part = (name, tags) => { writeFileSync(join(ui, `${name}.tsx`), `/**\n * A part.\n${tags.map((tag) => ` * ${tag}\n`).join('')} */\nfunction Part() { return null }\nexport { Part }\n`) }
    part('rule-part', ['@match-words fuel gauge, tank level', '@match-rule tag=input + type=!hidden,file + attr=!role + notInside=role:group + notInside=dialog', '@match-rule role=group + hasChild=button + hasChild=role:radio', '@program Stat'])
    part('none-part', ['@match-words a picture', '@match-none it draws on a canvas.', '@program none: It holds a drawing.'])
    writeFileSync(join(ui, 'wrap-part.tsx'), [
      '/** The props of the part. */', 'interface WrapProps {', '  /** The label of the part. */', '  label: string', '}', '/**', ' * A part.',
      ' * @match-words first word,', ' *   second synonym', ' * @match-rule tag=input', ' *   + type=text', ' * @program Stat', ' */',
      'function Wrap(_props: WrapProps) { return null }', 'export { Wrap }', '',
    ].join('\n'))
    const good = run('--ui', ui)
    expect(good.status, good.out).toBe(0)
    expect(good.list.meta['rule-part']).toEqual({
      name: 'rule-part', exports: ['Part'], purpose: 'A part.', matchWords: ['fuel gauge', 'tank level'],
      rules: [
        { tag: 'input', type: { exclude: ['hidden', 'file'] }, attr: { absent: ['role'] }, notInside: [{ kind: 'role', value: 'group' }, { kind: 'tag', value: 'dialog' }] },
        { role: ['group'], hasChild: [{ kind: 'tag', value: 'button' }, { kind: 'role', value: 'radio' }] },
      ],
      program: STAT_PROGRAM,
    })
    expect(good.list.meta['none-part']).toEqual({ name: 'none-part', exports: ['Part'], purpose: 'A part.', matchWords: ['a picture'], rules: [], matchNone: 'it draws on a canvas.', program: [] })
    expect(JSON.stringify(good.list.parts)).not.toContain('@match-')
    expect(good.list.parts['rule-part']).toContain('@program Stat')
    expect(good.list.meta['wrap-part']).toMatchObject({ matchWords: ['first word', 'second synonym'], rules: [{ tag: 'input', type: { allow: ['text'] } }] })
    for (const kept of ['A part.', '@program Stat', 'The label of the part.']) expect(good.list.parts['wrap-part']).toContain(kept)
    for (const gone of ['second synonym', 'type=text']) expect(good.list.parts['wrap-part']).not.toContain(gone)
    part('no-words', ['@match-none a fixture', '@program Stat'])
    part('no-rule', ['@match-words a thing', '@program Stat'])
    part('both', ['@match-words a thing', '@match-rule tag=hr', '@match-none a fixture', '@program Stat'])
    part('bad-key', ['@match-words a thing', '@match-rule foo=bar', '@program Stat'])
    part('empty-word', ['@match-words a thing,', '@match-none a fixture', '@program Stat'])
    part('two-tags', ['@match-words a thing', '@match-rule tag=button + tag=input', '@program Stat'])
    part('two-types', ['@match-words a thing', '@match-rule tag=input + type=text + type=!file', '@program Stat'])
    part('empty-role', ['@match-words a thing', '@match-rule role=group + hasChild=role:', '@program Stat'])
    part('upper-tag', ['@match-words a thing', '@match-rule tag=BUTTON', '@program Stat'])
    part('upper-ref', ['@match-words a thing', '@match-rule tag=button + notInside=Form', '@program Stat'])
    part('empty-attr', ['@match-words a thing', '@match-rule tag=pre + attr=!', '@program Stat'])
    part('space-value', ['@match-words a thing', '@match-rule tag= button', '@program Stat'])
    part('space-list', ['@match-words a thing', '@match-rule tag=button + notInside=role:group, form', '@program Stat'])
    const bad = run('--ui', ui)
    expect(bad.status).toBe(1)
    for (const line of [
      'no-words.tsx has no words in a tag @match-words.',
      'no-rule.tsx has neither @match-rule nor @match-none.',
      'both.tsx has both @match-rule and @match-none.',
      'bad-key.tsx has `@match-rule foo=bar`, and `foo=bar` is not one of',
      'empty-word.tsx has an empty word in @match-words.',
      'two-tags.tsx has `@match-rule tag=button + tag=input`, and `tag=input` repeats tag=, type=, or role=, which a rule has at most once.',
      'two-types.tsx has `@match-rule tag=input + type=text + type=!file`, and `type=!file` repeats tag=, type=, or role=, which a rule has at most once.',
      'empty-role.tsx has `@match-rule role=group + hasChild=role:`, and `hasChild=role:` is not',
      'upper-tag.tsx has `@match-rule tag=BUTTON`, and `tag=BUTTON` is not',
      'upper-ref.tsx has `@match-rule tag=button + notInside=Form`, and `notInside=Form` is not',
      'empty-attr.tsx has `@match-rule tag=pre + attr=!`, and `attr=!` is not',
      'space-value.tsx has `@match-rule tag= button`, and `tag= button` is not',
      'space-list.tsx has `@match-rule tag=button + notInside=role:group, form`, and `notInside=role:group, form` is not',
    ]) expect(bad.out).toContain(line)
    for (const fine of ['rule-part', 'none-part', 'wrap-part']) expect(bad.out).not.toContain(fine)
  }, 60_000)
})
