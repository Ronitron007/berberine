/**
 * The writers of the named agents of `first_run.agents.named`: Hermes (YAML), Gemini CLI, Zed, Windsurf, and LM Studio
 * (JSON). Each case runs in a temporary home folder. An add keeps the other entries and the comments, and makes one
 * backup. A file that does not parse stays the same. A removal removes only `berberine`. A Hermes entry with
 * `enabled: false` counts as no entry.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { backupPath, connectWriters, type ChatAppId, type ConnectEnv } from '../../../berberine/widget-main/src/connect/index.ts'
import { runCommand } from '../../../berberine/widget-main/src/connect/cli.ts'
import { parseConfig } from '../../../berberine/widget-main/src/connect/safe-edit.ts'
import { parseYaml as parseDocument } from '../../../berberine/widget-main/src/connect/hermes.ts'

const parseYaml = (text: string): unknown => parseDocument(text).toJS()

const ADAPTER = '/Users/someone/.berberine/bin/berberine-mcp'
const dirs: string[] = []
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }) })

async function setup(): Promise<{ env: ConnectEnv; home: string; roots: string; bin: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'connect-agents-'))
  dirs.push(dir)
  const home = join(dir, 'home')
  const roots = join(dir, 'Applications')
  const bin = join(dir, 'bin')
  for (const folder of [home, roots, bin]) await mkdir(folder, { recursive: true })
  return { env: { home, appRoots: [roots], path: `${bin}:/usr/bin:/bin`, run: runCommand }, home, roots, bin }
}

async function put(file: string, text: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, text)
}

const HERMES_CONFIG = `# Hermes config. Keep this comment.
model: hermes-4   # the model
mcp_servers:
  # The search server.
  search:
    command: search-mcp
    args: [--fast]
terminal:
  backend: local
`

describe('first_run.agents.named: the Hermes writer', () => {
  const file = (home: string): string => join(home, '.hermes', 'config.yaml')

  it('adds the entry, keeps each comment, the order, and each other key, and makes one backup', async () => {
    const { env, home } = await setup()
    await put(file(home), HERMES_CONFIG)
    const hermes = connectWriters(env).hermes
    expect(await hermes.state()).toBe(false)
    expect(await hermes.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    for (const comment of ['# Hermes config. Keep this comment.', '# the model', '# The search server.']) expect(text).toContain(comment)
    expect(text).toContain('args: [--fast]')
    expect(text.indexOf('model:')).toBeLessThan(text.indexOf('mcp_servers:'))
    expect(text.indexOf('mcp_servers:')).toBeLessThan(text.indexOf('terminal:'))
    expect(parseYaml(text)).toEqual({
      model: 'hermes-4',
      mcp_servers: { search: { command: 'search-mcp', args: ['--fast'] }, berberine: { command: ADAPTER, args: ['--app', 'hermes'] } },
      terminal: { backend: 'local' },
    })
    expect(await hermes.state()).toBe(true)
    expect(await hermes.command()).toBe(ADAPTER)
    expect(await readFile(backupPath(file(home)), 'utf8')).toBe(HERMES_CONFIG)
    await hermes.add('/another/berberine-mcp')
    expect(await readFile(backupPath(file(home)), 'utf8')).toBe(HERMES_CONFIG)
  })

  it('removes only the entry berberine, with the comments kept', async () => {
    const { env, home } = await setup()
    await put(file(home), HERMES_CONFIG)
    const hermes = connectWriters(env).hermes
    await hermes.add(ADAPTER)
    expect(await hermes.remove()).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    expect(text).not.toContain('berberine')
    expect(text).toContain('# The search server.')
    expect(parseYaml(text)).toEqual(parseYaml(HERMES_CONFIG))
    expect(await hermes.state()).toBe(false)
  })

  it('adds the key mcp_servers at the end of a file that has none', async () => {
    const { env, home } = await setup()
    const config = '# mine\nmodel: hermes-4\n'
    await put(file(home), config)
    expect(await connectWriters(env).hermes.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    expect(text.startsWith(config)).toBe(true)
    expect(parseYaml(text)).toEqual({ model: 'hermes-4', mcp_servers: { berberine: { command: ADAPTER, args: ['--app', 'hermes'] } } })
  })

  it('makes a missing config and its folder, with no backup', async () => {
    const { env, home } = await setup()
    expect(await connectWriters(env).hermes.add(ADAPTER)).toEqual({ ok: true })
    expect(parseYaml(await readFile(file(home), 'utf8'))).toEqual({ mcp_servers: { berberine: { command: ADAPTER, args: ['--app', 'hermes'] } } })
    await expect(stat(backupPath(file(home)))).rejects.toThrow()
  })

  it('counts an entry with enabled: false as no entry, and Connect turns it on', async () => {
    const { env, home } = await setup()
    await put(file(home), `mcp_servers:\n  berberine:\n    command: ${ADAPTER}\n    args: [--app, hermes]\n    enabled: false\n`)
    const hermes = connectWriters(env).hermes
    expect(await hermes.state()).toBe(false)
    expect(await hermes.command()).toBe(ADAPTER)
    expect(await hermes.add(ADAPTER)).toEqual({ ok: true })
    expect(await hermes.state()).toBe(true)
    // PyYAML reads YAML 1.1, where `no` is false.
    await put(file(home), `mcp_servers:\n  berberine:\n    command: ${ADAPTER}\n    enabled: no\n`)
    expect(await hermes.state()).toBe(false)
  })

  it('writes nothing when the entry is already there', async () => {
    const { env, home } = await setup()
    await put(file(home), HERMES_CONFIG)
    const hermes = connectWriters(env).hermes
    await hermes.add(ADAPTER)
    const once = await readFile(file(home), 'utf8')
    await rm(backupPath(file(home)))
    expect(await hermes.add(ADAPTER)).toEqual({ ok: true })
    expect(await readFile(file(home), 'utf8')).toBe(once)
    await expect(stat(backupPath(file(home)))).rejects.toThrow()
  })

  it.each([
    ['YAML that does not parse', 'mcp_servers:\n  search: [a\n'],
    ['a file that is not a map', '- a\n- b\n'],
    ['mcp_servers that is a list', 'mcp_servers:\n  - a\n'],
    ['mcp_servers that is an alias', 'base: &b\n  x:\n    command: y\nmcp_servers: *b\n'],
    ['mcp_servers with a merge key', 'base: &b\n  x:\n    command: y\nmcp_servers:\n  <<: *b\n'],
  ])('leaves %s byte for byte, and answers config-unreadable', async (_name, text) => {
    const { env, home } = await setup()
    await put(file(home), text)
    const hermes = connectWriters(env).hermes
    expect(await hermes.add(ADAPTER)).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await hermes.remove()).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await readFile(file(home), 'utf8')).toBe(text)
    await expect(stat(backupPath(file(home)))).rejects.toThrow()
  })

  it('keeps the comment of an empty mcp_servers key', async () => {
    const { env, home } = await setup()
    await put(file(home), 'model: x\nmcp_servers: # none yet\nterminal: local\n')
    expect(await connectWriters(env).hermes.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    expect(text).toContain('# none yet')
    expect(parseYaml(text)).toEqual({ model: 'x', mcp_servers: { berberine: { command: ADAPTER, args: ['--app', 'hermes'] } }, terminal: 'local' })
  })

  it('edits config.yaml in HERMES_HOME', async () => {
    const { env, home } = await setup()
    const hermesHome = join(home, 'hermes-home')
    const hermes = connectWriters({ ...env, hermesHome }).hermes
    expect(await hermes.detect()).toBe(false)
    expect(await hermes.add(ADAPTER)).toEqual({ ok: true })
    expect(await hermes.detect()).toBe(true)
    expect(parseYaml(await readFile(join(hermesHome, 'config.yaml'), 'utf8'))).toMatchObject({ mcp_servers: { berberine: { command: ADAPTER } } })
    await expect(stat(file(home))).rejects.toThrow()
    expect(hermes.configFile).toBe('~/hermes-home/config.yaml')
    expect(hermes.preview(ADAPTER)).toBe(`"mcp_servers": { "berberine": {"command":"${ADAPTER}","args":["--app","hermes"]} }`)
  })

  it('finds Hermes by the folder of its config, Hermes.app, or the CLI hermes', async () => {
    const byFolder = await setup()
    expect(await connectWriters(byFolder.env).hermes.detect()).toBe(false)
    await mkdir(join(byFolder.home, '.hermes'))
    expect(await connectWriters(byFolder.env).hermes.detect()).toBe(true)
    const byApp = await setup()
    await mkdir(join(byApp.roots, 'Hermes.app'))
    expect(await connectWriters(byApp.env).hermes.detect()).toBe(true)
    const byCli = await setup()
    await put(join(byCli.bin, 'hermes'), '#!/bin/sh\n')
    await chmod(join(byCli.bin, 'hermes'), 0o755)
    expect(await connectWriters(byCli.env).hermes.detect()).toBe(true)
  })
})

/**
 * The lines that an edit adds and removes: the lines before the first change and after the last change must be the
 * same bytes. Each line keeps its line end.
 */
function lineDiff(before: string, after: string): { removed: string[]; added: string[] } {
  const a = before.split(/(?<=\n)/u)
  const b = after.split(/(?<=\n)/u)
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1
  return { removed: a.slice(head, a.length - tail), added: b.slice(head, b.length - tail) }
}

/** The shapes of a real Hermes config: comment blocks under sections, a block scalar first, long lines, wide comments. */
const REAL_SHAPES = `welcome: |
      Hello from Hermes.
      This block scalar is the first indented line.
model:
  default: hermes-4-405b    # the model, with a wide gap before this comment
  provider: nous
  system_prompt: "You are Hermes, a helpful assistant. Answer with care, and cite each source that you use in the answer."

# =============================================================================
# Database
# =============================================================================
db:
  mode: wal
  # synchronous: FULL
  # cache_size: 2000

# === Runtime Limits ===
limits:
  max_turns: 90
  # timeout: 600
`

describe('first_run.agents.named: the Hermes writer changes only the lines of its entry', () => {
  const file = (home: string): string => join(home, '.hermes', 'config.yaml')
  const ENTRY_LINES = ['mcp_servers:\n', '  berberine:\n', `    command: ${ADAPTER}\n`, '    args:\n', '      - --app\n', '      - hermes\n']

  it.each([['LF', '\n'], ['CRLF', '\r\n']])('appends the table to a %s file with no mcp_servers, and a removal gives the bytes back', async (_name, eol) => {
    const { env, home } = await setup()
    const original = REAL_SHAPES.replaceAll('\n', eol)
    await put(file(home), original)
    const hermes = connectWriters(env).hermes
    expect(await hermes.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    expect(text.startsWith(original)).toBe(true)
    expect(text.slice(original.length)).toBe(ENTRY_LINES.join('').replaceAll('\n', eol))
    expect(parseYaml(text)).toMatchObject({ mcp_servers: { berberine: { command: ADAPTER, args: ['--app', 'hermes'] } } })
    expect(await hermes.remove()).toEqual({ ok: true })
    expect(await readFile(file(home), 'utf8')).toBe(original)
  })

  it('adds one line end first to a file whose last line has none', async () => {
    const { env, home } = await setup()
    await put(file(home), 'model: x')
    expect(await connectWriters(env).hermes.add(ADAPTER)).toEqual({ ok: true })
    expect(await readFile(file(home), 'utf8')).toBe(`model: x\n${ENTRY_LINES.join('')}`)
  })

  it('inserts the entry at the end of an mcp_servers map with the indent of its other entries, and only adds lines', async () => {
    const { env, home } = await setup()
    const original = `${REAL_SHAPES}mcp_servers:\n    search:    # wide comment\n        command: search-mcp\n        # args: [--slow]\n\n# === After ===\ntail: 1\n`
    await put(file(home), original)
    const hermes = connectWriters(env).hermes
    expect(await hermes.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    expect(lineDiff(original, text)).toEqual({
      removed: [],
      added: ['    berberine:\n', `        command: ${ADAPTER}\n`, '        args:\n', '            - --app\n', '            - hermes\n'],
    })
    expect(await hermes.remove()).toEqual({ ok: true })
    expect(await readFile(file(home), 'utf8')).toBe(original)
  })

  it('replaces only the lines of an entry for another path', async () => {
    const { env, home } = await setup()
    const original = `${REAL_SHAPES}mcp_servers:\n  berberine:\n    command: /old/berberine-mcp\n    args: [--app, hermes]\n    enabled: false\n  search:\n    command: search-mcp\n`
    await put(file(home), original)
    expect(await connectWriters(env).hermes.add(ADAPTER)).toEqual({ ok: true })
    expect(lineDiff(original, await readFile(file(home), 'utf8'))).toEqual({
      // The line `  berberine:` is the same, so the diff starts after it.
      removed: ['    command: /old/berberine-mcp\n', '    args: [--app, hermes]\n', '    enabled: false\n'],
      added: ENTRY_LINES.slice(2),
    })
  })

  it('fills an empty mcp_servers: {} in place', async () => {
    const { env, home } = await setup()
    await put(file(home), 'model: x\nmcp_servers: {}\ntail: 1\n')
    expect(await connectWriters(env).hermes.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file(home), 'utf8')
    expect(parseYaml(text)).toEqual({ model: 'x', mcp_servers: { berberine: { command: ADAPTER, args: ['--app', 'hermes'] } }, tail: 1 })
    expect(text.endsWith('tail: 1\n')).toBe(true)
  })

  it('refuses an mcp_servers flow map with entries, and changes nothing', async () => {
    const { env, home } = await setup()
    const original = 'mcp_servers: {search: {command: s}}\n'
    await put(file(home), original)
    expect(await connectWriters(env).hermes.add(ADAPTER)).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await readFile(file(home), 'utf8')).toBe(original)
  })
})

/** The JSON writers of `first_run.agents.named`: the file, the key of the table of servers, and the bundles or CLIs. */
interface JsonAgent { id: ChatAppId; file: string[]; key: string; entry: Record<string, unknown>; bundle?: string; cli?: string }
const JSON_AGENTS: readonly JsonAgent[] = [
  { id: 'gemini-cli', file: ['.gemini', 'settings.json'], key: 'mcpServers', entry: { command: ADAPTER, args: ['--app', 'gemini-cli'] }, cli: 'gemini' },
  { id: 'zed', file: ['.config', 'zed', 'settings.json'], key: 'context_servers', entry: { command: ADAPTER, args: ['--app', 'zed'], env: {} }, bundle: 'Zed.app' },
  { id: 'windsurf', file: ['.codeium', 'windsurf', 'mcp_config.json'], key: 'mcpServers', entry: { command: ADAPTER, args: ['--app', 'windsurf'] }, bundle: 'Devin.app' },
  { id: 'lm-studio', file: ['.lmstudio', 'mcp.json'], key: 'mcpServers', entry: { command: ADAPTER, args: ['--app', 'lm-studio'] }, bundle: 'LM Studio.app' },
]

describe.each(JSON_AGENTS)('first_run.agents.named: the JSON writer of $id', ({ id, file, key, entry, bundle, cli }) => {
  const config = `{
  // Mine. Keep this comment.
  "${key}": {
    "other": { "command": "other-server", "args": [] }
  },
  "theme": "dark"
}
`
  it('adds the entry under its key, keeps the other entry and the comment, and makes one backup; a removal removes only berberine', async () => {
    const { env, home } = await setup()
    const path = join(home, ...file)
    await put(path, config)
    const writer = connectWriters(env)[id]
    expect(await writer.state()).toBe(false)
    expect(await writer.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(path, 'utf8')
    expect(text).toContain('// Mine. Keep this comment.')
    expect(parseConfig(text)).toEqual({ [key]: { other: { command: 'other-server', args: [] }, berberine: entry }, theme: 'dark' })
    expect(await writer.state()).toBe(true)
    expect(await writer.command()).toBe(ADAPTER)
    expect(await readFile(backupPath(path), 'utf8')).toBe(config)
    expect(writer.configFile).toBe(`~/${file.join('/')}`)
    expect(writer.preview(ADAPTER)).toBe(`"${key}": { "berberine": ${JSON.stringify(entry)} }`)
    expect(await writer.remove()).toEqual({ ok: true })
    const after = await readFile(path, 'utf8')
    expect(after).toContain('// Mine. Keep this comment.')
    expect(parseConfig(after)).toEqual({ [key]: { other: { command: 'other-server', args: [] } }, theme: 'dark' })
  })

  it('leaves a file that does not parse byte for byte', async () => {
    const { env, home } = await setup()
    const path = join(home, ...file)
    const broken = `{ "${key}": { "other": `
    await put(path, broken)
    expect(await connectWriters(env)[id].add(ADAPTER)).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await readFile(path, 'utf8')).toBe(broken)
  })

  it('finds the agent by its app bundle or its CLI', async () => {
    const { env, roots, bin } = await setup()
    const writer = connectWriters(env)[id]
    expect(await writer.detect()).toBe(false)
    if (bundle !== undefined) await mkdir(join(roots, bundle))
    if (cli !== undefined) {
      await put(join(bin, cli), '#!/bin/sh\n')
      await chmod(join(bin, cli), 0o755)
    }
    expect(await writer.detect()).toBe(true)
  })
})
