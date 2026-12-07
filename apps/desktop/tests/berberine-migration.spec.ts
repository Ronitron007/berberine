/**
 * rename.migration: a data home of the old app name becomes the berberine home. Each test builds the old layout in a
 * temporary folder, with the names and the absolute `link:` paths that the old app wrote.
 */
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AGENTS_RECORD, MOVE_RECORD, migrateDataHome, type MigrationResult } from '../src/berberine-migration.ts'
import { migrateConnectEntries, RENAME_AGENTS_RECORD } from '../../../berberine/widget-main/src/connect/index.ts'
import { runCommand } from '../../../berberine/widget-main/src/connect/cli.ts'

/**
 * A stop of the process: each change of the disk by the migration counts down `left`, and the change at 0 throws in its
 * place. The throw ends the run as a death would, because no later step runs. `log` records each change while it is set.
 */
const stop = vi.hoisted(() => ({ left: Number.POSITIVE_INFINITY, log: undefined as string[] | undefined }))
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>()
  const guard = <A extends unknown[], R>(name: string, at: number, change: (...args: A) => R) => (...args: A): R => {
    stop.log?.push(`${name} ${String(args[at])}`)
    if (stop.left <= 0) throw new Error('the process stopped here')
    stop.left -= 1
    return change(...args)
  }
  const changes = {
    renameSync: guard('rename', 0, fs.renameSync),
    writeFileSync: guard('write', 0, fs.writeFileSync),
    rmSync: guard('rm', 0, fs.rmSync),
    symlinkSync: guard('symlink', 1, fs.symlinkSync),
    unlinkSync: guard('unlink', 0, fs.unlinkSync),
  }
  return { ...fs, ...changes, default: { ...fs, ...changes } }
})

const OLD = 'deepwidgets'
const folders: string[] = []
afterEach(() => {
  stop.left = Number.POSITIVE_INFINITY
  stop.log = undefined
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

/** A new temporary folder for the operator, with its real path. */
function userFolder(): string {
  const user = realpathSync(mkdtempSync(join(tmpdir(), 'brne-migration-')))
  folders.push(user)
  return user
}

/** Run the migration, and stop it at the change `at` (counted from 0) when `at` is set. */
function migrate(user: string, env: Record<string, string>, home: string, at?: number): MigrationResult & { changes: string[] } {
  const changes: string[] = []
  stop.log = changes
  stop.left = at ?? Number.POSITIVE_INFINITY
  try {
    return { ...migrateDataHome(user, env, home), changes }
  } finally {
    stop.left = Number.POSITIVE_INFINITY
    stop.log = undefined
  }
}

function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

/** An old home at `home`, with one agent widget `a` whose sources are in `<user>/agent/a`. */
function oldHome(user: string, home: string): { source: string } {
  const data = join(home, OLD)
  put(join(data, 'settings.json'), '{"modes":{"create":false}}\n')
  put(join(data, 'committed.json'), `{"a":"${OLD}-agent-a.b"}\n`)
  const version = join(data, 'kit', 'versions', '1')
  put(join(version, 'package.json'), `{"name":"${OLD}-kit","dependencies":{"@${OLD}/shell":"link:./core/@${OLD}/shell","date-fns":"4.1.0"}}\n`)
  put(join(version, 'pnpm-workspace.yaml'), `overrides:\n  "@${OLD}/shell": "link:./core/@${OLD}/shell"\n`)
  put(join(version, 'pnpm-lock.yaml'), `importers:\n  .:\n    dependencies:\n      '@${OLD}/shell':\n        specifier: link:./core/@${OLD}/shell\n`)
  put(join(version, '.pnpmfile.cjs'), `// ERR_${OLD.toUpperCase()}_KIT_REFUSED\n`)
  mkdirSync(join(version, 'core', `@${OLD}`, 'shell'), { recursive: true })
  put(join(version, 'node_modules', `.${OLD}-kit-whole`), '')
  symlinkSync('versions/1', join(data, 'kit', 'current'))
  put(join(home, 'bin', `${OLD}-mcp`), '#!/bin/sh\n')
  const profile = join(home, 'profiles', 'desktop')
  const widgets = join(profile, `${OLD}-widgets`)
  const source = join(user, 'agent', 'a')
  put(join(profile, 'package.json'), JSON.stringify({
    dependencies: { [`${OLD}-agent-a.b`]: `link:${widgets}/a.b` },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', `@${OLD}/widget-main`, `${OLD}-agent-a.b`] } },
    note: `${home}-bridge stays`,
  }))
  put(join(profile, 'pnpm-lock.yaml'), `      ${OLD}-agent-a.b:\n        version: link:../../..${widgets}/a.b\n`)
  put(join(profile, 'cordis.patch.yml'), `- id: ${OLD}-widget-sample\n  disabled: true\n`)
  put(join(profile, `${OLD}-template-bundles.json`), `{"bundles":["@${OLD}/widgets"]}\n`)
  put(join(profile, `${OLD}-seed-widgets.json`), '{"slugs":["canvas"]}\n')
  put(join(widgets, 'a.b', 'package.json'), `{"name":"${OLD}-agent-a.b","description":"deepWidgets widget A"}\n`)
  put(join(widgets, 'a.b', 'cordis.patch.yml'), `- insert:\n    - id: ${OLD}-agent-a.b\n`)
  put(join(widgets, 'a.b', `${OLD}-widget.json`), JSON.stringify({ slug: 'a', source }))
  mkdirSync(join(profile, 'node_modules'), { recursive: true })
  symlinkSync(relative(join(profile, 'node_modules'), join(widgets, 'a.b')), join(profile, 'node_modules', `${OLD}-agent-a.b`))
  put(join(source, 'src', 'index.ts'), `import type { WidgetContext } from '${OLD}:widget'\n`)
  put(join(source, 'page', 'main.tsx'), `import { mountWidget } from '@${OLD}/widget-kit'\n`)
  put(join(source, 'page', 'styles.css'), `@import "@${OLD}/shell/page.css";\n/* dw-core:begin */\n@layer dw-core { .dw-state { color: red } }\n/* dw-core:end */\n`)
  put(join(source, 'page', 'library.tsx'), '<p data-dw="note" className="dwm-row dw-notice" />\n')
  // Text of the agent that only looks like the old prefix stays.
  put(join(source, 'page', 'other.css'), '.kdw-core, .a-dw-core, .dw-coreish, .dw-x, .dw-statement { --dw-gap: 1px } [data-dw-x] {}\n')
  return { source }
}

/** Each file, link, and folder under `root`, with the text of each file. `root` is written as `<user>`. */
function tree(root: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (folder: string): void => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name)
      const key = relative(root, path)
      const stat = lstatSync(path)
      if (stat.isSymbolicLink()) out[key] = `link ${readlinkSync(path).replaceAll(root, '<user>')}`
      else if (stat.isDirectory()) {
        out[key] = 'folder'
        walk(path)
      } else out[key] = `file ${readFileSync(path, 'utf8').replaceAll(root, '<user>')}`
    }
  }
  walk(root)
  return out
}

describe('rename.migration', () => {
  it('moves the default home and rewrites each name and each absolute path; a second run changes nothing', () => {
    const user = realpathSync(mkdtempSync(join(tmpdir(), 'brne-migration-')))
    folders.push(user)
    const old = join(user, `.${OLD}`)
    const home = join(user, '.berberine')
    const { source } = oldHome(user, old)

    const first = migrateDataHome(user, {}, home)
    expect(first.lines.join('\n')).not.toMatch(/stopped/)
    expect(lstatSync(old).isFile()).toBe(true)
    expect(readFileSync(old, 'utf8')).toContain('stops the app before the rename')
    expect(existsSync(join(home, MOVE_RECORD))).toBe(false)
    const data = join(home, 'berberine')
    expect(readFileSync(join(data, 'committed.json'), 'utf8')).toBe('{"a":"berberine-agent-a.b"}\n')
    expect(readFileSync(join(data, 'settings.json'), 'utf8')).toBe('{"modes":{"create":false}}\n')
    expect(JSON.parse(readFileSync(join(data, AGENTS_RECORD), 'utf8'))).toEqual({ entry: OLD, adapters: [join(home, 'bin', `${OLD}-mcp`), join(old, 'bin', `${OLD}-mcp`)] })
    expect(existsSync(join(home, 'bin', `${OLD}-mcp`))).toBe(false)

    const version = join(data, 'kit', 'versions', '1')
    expect(readFileSync(join(version, 'package.json'), 'utf8')).toBe('{"name":"berberine-kit","dependencies":{"@berberine/shell":"link:./core/@berberine/shell","date-fns":"4.1.0"}}\n')
    expect(readFileSync(join(version, 'pnpm-lock.yaml'), 'utf8')).toContain('specifier: link:./core/@berberine/shell')
    expect(readFileSync(join(version, '.pnpmfile.cjs'), 'utf8')).toContain(OLD.toUpperCase())
    expect(existsSync(join(version, 'core', `@${OLD}`))).toBe(false)
    expect(existsSync(join(version, 'node_modules'))).toBe(false)

    const profile = join(home, 'profiles', 'desktop')
    const widgets = join(profile, 'berberine-widgets')
    const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8')) as Record<string, unknown>
    expect(manifest).toEqual({
      dependencies: { 'berberine-agent-a.b': `link:${widgets}/a.b` },
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@berberine/widget-main', 'berberine-agent-a.b'] } },
      note: `${old}-bridge stays`,
    })
    expect(readFileSync(join(profile, 'pnpm-lock.yaml'), 'utf8')).toBe(`      berberine-agent-a.b:\n        version: link:../../..${widgets}/a.b\n`)
    expect(readFileSync(join(profile, 'cordis.patch.yml'), 'utf8')).toBe('- id: berberine-widget-sample\n  disabled: true\n')
    expect(readFileSync(join(profile, 'berberine-template-bundles.json'), 'utf8')).toBe('{"bundles":["@berberine/widgets"]}\n')
    expect(readFileSync(join(profile, 'berberine-seed-widgets.json'), 'utf8')).toBe('{"slugs":["canvas"]}\n')
    expect(readFileSync(join(widgets, 'a.b', 'package.json'), 'utf8')).toBe('{"name":"berberine-agent-a.b","description":"berberine widget A"}\n')
    expect(existsSync(join(widgets, 'a.b', 'berberine-widget.json'))).toBe(true)
    const link = join(profile, 'node_modules', 'berberine-agent-a.b')
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(realpathSync(link)).toBe(join(widgets, 'a.b'))
    expect(existsSync(join(profile, 'node_modules', `${OLD}-agent-a.b`))).toBe(false)
    expect(readlinkSync(link)).not.toContain(OLD)

    expect(readFileSync(join(source, 'src', 'index.ts'), 'utf8')).toBe("import type { WidgetContext } from 'berberine:widget'\n")
    expect(readFileSync(join(source, 'page', 'main.tsx'), 'utf8')).toBe("import { mountWidget } from '@berberine/widget-kit'\n")
    expect(readFileSync(join(source, 'page', 'styles.css'), 'utf8')).toBe('@import "@berberine/shell/page.css";\n/* brne-core:begin */\n@layer brne-core { .brne-state { color: red } }\n/* brne-core:end */\n')
    expect(readFileSync(join(source, 'page', 'library.tsx'), 'utf8')).toBe('<p data-brne="note" className="brnem-row brne-notice" />\n')
    expect(readFileSync(join(source, 'page', 'other.css'), 'utf8')).toBe('.kdw-core, .a-dw-core, .dw-coreish, .dw-x, .dw-statement { --dw-gap: 1px } [data-dw-x] {}\n')

    expect(migrateDataHome(user, {}, home).lines).toEqual([])
  })

  it('renames the folders of an explicit home in place, and records the old adapter path of that home', () => {
    const user = realpathSync(mkdtempSync(join(tmpdir(), 'brne-migration-')))
    folders.push(user)
    const home = join(user, 'custom-home')
    oldHome(user, home)
    migrateDataHome(user, { DSH_HOME: home }, home)
    expect(existsSync(join(home, 'berberine', 'settings.json'))).toBe(true)
    expect(existsSync(join(home, 'bin', `${OLD}-mcp`))).toBe(false)
    expect(JSON.parse(readFileSync(join(home, 'berberine', AGENTS_RECORD), 'utf8'))).toEqual({ entry: OLD, adapters: [join(home, 'bin', `${OLD}-mcp`)] })
    const profile = join(home, 'profiles', 'desktop')
    expect(realpathSync(join(profile, 'node_modules', 'berberine-agent-a.b'))).toBe(join(profile, 'berberine-widgets', 'a.b'))
  })

  it('leaves both homes as they are when the new home already exists', () => {
    const user = realpathSync(mkdtempSync(join(tmpdir(), 'brne-migration-')))
    folders.push(user)
    oldHome(user, join(user, `.${OLD}`))
    mkdirSync(join(user, '.berberine'))
    const result = migrateDataHome(user, {}, join(user, '.berberine'))
    expect(result.lines).toEqual([`both ${join(user, `.${OLD}`)} and ${join(user, '.berberine')} exist; the app uses ${join(user, '.berberine')} and leaves ${join(user, `.${OLD}`)} as it is`])
    expect(existsSync(join(user, `.${OLD}`, OLD, 'settings.json'))).toBe(true)
  })

  it('keeps a folder that the app before the rename made at the old place after the move', () => {
    const user = userFolder()
    const old = join(user, `.${OLD}`)
    const home = join(user, '.berberine')
    oldHome(user, old)
    const at = migrate(user, {}, home).changes.indexOf(`rename ${old}.berberine-rename.tmp`) - 1
    expect(at).toBeGreaterThan(0)
    const again = userFolder()
    const againOld = join(again, `.${OLD}`)
    oldHome(again, againOld)
    migrate(again, {}, join(again, '.berberine'), at)
    mkdirSync(join(againOld, OLD), { recursive: true })
    const lines = migrate(again, {}, join(again, '.berberine')).lines
    expect(lines).toContain(`${againOld} is a folder again; the app before the rename made it after the move`)
    expect(lines.join('\n')).not.toMatch(/stopped/)
    expect(existsSync(join(again, '.berberine', MOVE_RECORD))).toBe(false)
  })

  it('does not move the default home while BERBERINE_HOME or DSH_HOME names another home', () => {
    const user = realpathSync(mkdtempSync(join(tmpdir(), 'brne-migration-')))
    folders.push(user)
    oldHome(user, join(user, `.${OLD}`))
    migrateDataHome(user, { BERBERINE_HOME: join(user, 'other') }, join(user, 'other'))
    expect(existsSync(join(user, `.${OLD}`, OLD, 'settings.json'))).toBe(true)
    expect(existsSync(join(user, '.berberine'))).toBe(false)
  })

  it('ends with the same disk as one full run when the process stops at any change of the disk', () => {
    const reference = userFolder()
    oldHome(reference, join(reference, `.${OLD}`))
    const count = migrate(reference, {}, join(reference, '.berberine')).changes.length
    const want = tree(reference)
    expect(count).toBeGreaterThan(20)
    for (let at = 0; at < count; at += 1) {
      const user = userFolder()
      const home = join(user, '.berberine')
      oldHome(user, join(user, `.${OLD}`))
      expect(migrate(user, {}, home, at).lines.join('\n'), `stop at ${String(at)}`).toMatch(/stopped/)
      expect(migrate(user, {}, home).lines.join('\n'), `stop at ${String(at)}`).not.toMatch(/stopped|both/)
      expect(tree(user), `stop at ${String(at)}`).toEqual(want)
      expect(migrate(user, {}, home).lines, `stop at ${String(at)}`).toEqual([])
    }
  })

  it('goes on with the kit at the next start when the run stopped after the rewrite of the kit files', () => {
    const user = userFolder()
    const home = join(user, '.berberine')
    oldHome(user, join(user, `.${OLD}`))
    const version = join(home, 'berberine', 'kit', 'versions', '1')
    const changes = migrate(user, {}, home).changes
    for (const target of [join(version, 'node_modules'), join(version, 'core', `@${OLD}`)]) {
      const at = changes.indexOf(`rm ${target}`)
      expect(at).toBeGreaterThan(0)
      const again = userFolder()
      const againHome = join(again, '.berberine')
      oldHome(again, join(again, `.${OLD}`))
      expect(migrate(again, {}, againHome, at).lines.join('\n')).toMatch(/stopped/)
      const againVersion = join(againHome, 'berberine', 'kit', 'versions', '1')
      expect(readFileSync(join(againVersion, 'package.json'), 'utf8')).toContain('@berberine/shell')
      expect(existsSync(join(againVersion, 'core', `@${OLD}`))).toBe(true)
      migrate(again, {}, againHome)
      expect(existsSync(join(againVersion, 'core', `@${OLD}`))).toBe(false)
      expect(existsSync(join(againVersion, 'node_modules'))).toBe(false)
    }
  })

  it('rewrites the page sources at the next start when the run stopped after the move of the meta file', () => {
    const user = userFolder()
    const home = join(user, '.berberine')
    oldHome(user, join(user, `.${OLD}`))
    const meta = join(home, 'profiles', 'desktop', 'berberine-widgets', 'a.b', `${OLD}-widget.json`)
    const at = migrate(user, {}, home).changes.indexOf(`rename ${meta}`) + 1
    expect(at).toBeGreaterThan(0)
    const again = userFolder()
    const againHome = join(again, '.berberine')
    const { source } = oldHome(again, join(again, `.${OLD}`))
    expect(migrate(again, {}, againHome, at).lines.join('\n')).toMatch(/stopped/)
    expect(existsSync(join(againHome, 'profiles', 'desktop', 'berberine-widgets', 'a.b', 'berberine-widget.json'))).toBe(true)
    expect(readFileSync(join(source, 'page', 'main.tsx'), 'utf8')).toContain(`@${OLD}/widget-kit`)
    migrate(again, {}, againHome)
    expect(readFileSync(join(source, 'page', 'main.tsx'), 'utf8')).toBe("import { mountWidget } from '@berberine/widget-kit'\n")
    expect(readFileSync(join(source, 'src', 'index.ts'), 'utf8')).toBe("import type { WidgetContext } from 'berberine:widget'\n")
    expect(readdirSync(join(againHome, 'profiles', 'desktop', 'berberine-widgets', 'a.b'))).not.toContain('.berberine-sources-pending')
  })
})

describe('rename.migration: the entries of the chat apps', () => {
  it('moves each old entry that names an adapter of the record to the new name, then removes the record', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'brne-connect-')))
    folders.push(dir)
    const home = join(dir, 'home')
    const bin = join(dir, 'bin')
    const log = join(dir, 'cli.log')
    put(join(home, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'x' }, [OLD]: { command: `/u/.${OLD}/bin/${OLD}-mcp`, args: ['--app', 'cursor'] } } }))
    put(join(home, '.claude.json'), JSON.stringify({ mcpServers: { [OLD]: { command: `/u/.${OLD}/bin/${OLD}-mcp`, args: ['--app', 'claude-code'] } } }))
    // An entry of another home, such as a test home, stays.
    const other = { mcpServers: { [OLD]: { type: 'stdio', command: `/other/bin/${OLD}-mcp`, args: ['--app', 'vscode'] } } }
    put(join(home, '.copilot', 'mcp-config.json'), JSON.stringify(other))
    put(join(bin, 'claude'), `#!/bin/sh\n(for a in "$@"; do printf '%s ' "$a"; done; printf '\\n') >> '${log}'\n`)
    chmodSync(join(bin, 'claude'), 0o755)
    const record = join(dir, 'berberine-home', 'berberine', RENAME_AGENTS_RECORD)
    put(record, JSON.stringify({ entry: OLD, adapters: [`/u/.${OLD}/bin/${OLD}-mcp`] }))
    const env = { home, appRoots: [], path: `${bin}:/usr/bin:/bin`, run: runCommand }

    const lines = await migrateConnectEntries(env, join(dir, 'berberine-home'), record)
    expect(lines).toEqual(['Claude Code: the old entry is now the entry berberine', 'Cursor: the old entry is now the entry berberine'])
    const cursor = JSON.parse(readFileSync(join(home, '.cursor', 'mcp.json'), 'utf8')) as { mcpServers: Record<string, unknown> }
    expect(cursor.mcpServers).toEqual({ other: { command: 'x' }, berberine: { command: join(dir, 'berberine-home', 'bin', 'berberine-mcp'), args: ['--app', 'cursor'] } })
    expect(readFileSync(log, 'utf8').split('\n').filter(Boolean)).toEqual([
      `mcp add --scope user berberine -- ${join(dir, 'berberine-home', 'bin', 'berberine-mcp')} --app claude-code `,
      `mcp remove --scope user ${OLD} `,
    ])
    expect(JSON.parse(readFileSync(join(home, '.copilot', 'mcp-config.json'), 'utf8'))).toEqual(other)
    expect(existsSync(record)).toBe(false)
    expect(await migrateConnectEntries(env, join(dir, 'berberine-home'), record)).toEqual([])
  })
})
