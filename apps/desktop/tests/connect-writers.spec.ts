/**
 * The writers of the Connect step (`connect.writers`): the safe edit of a JSON config (other entries, comments, the
 * format, one backup, a file that does not parse), the CLI writers with stub `claude` and `codex` commands, a missing
 * CLI, the removal, and the detection of an app bundle.
 */
import { chmod, lstat, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { backupPath, connectWriters, type ConnectEnv } from '../../../berberine/widget-main/src/connect/index.ts'
import { runCommand } from '../../../berberine/widget-main/src/connect/cli.ts'
import { parseConfig } from '../../../berberine/widget-main/src/connect/safe-edit.ts'

const ADAPTER = '/Users/someone/.berberine/bin/berberine-mcp'
const dirs: string[] = []
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }) })

/** A temporary home folder, app roots, and a folder for stub CLIs that is on the `PATH` of the env. */
async function setup(): Promise<{ env: ConnectEnv; home: string; roots: string; bin: string; log: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'connect-writers-'))
  dirs.push(dir)
  const home = join(dir, 'home')
  const roots = join(dir, 'Applications')
  const bin = join(dir, 'bin')
  const log = join(dir, 'cli.log')
  await mkdir(home, { recursive: true })
  await mkdir(roots, { recursive: true })
  await mkdir(bin, { recursive: true })
  return { env: { home, appRoots: [roots], path: `${bin}:/usr/bin:/bin`, run: runCommand }, home, roots, bin, log }
}

/** A stub CLI that appends its arguments, one call on each line and separated by a tab, to `log`. */
async function stub(bin: string, name: string, log: string, exitCode = 0): Promise<void> {
  const file = join(bin, name)
  await writeFile(file, `#!/bin/sh\n(for a in "$@"; do printf '%s\\t' "$a"; done; printf '\\n') >> '${log}'\nexit ${String(exitCode)}\n`)
  await chmod(file, 0o755)
}
const calls = async (log: string): Promise<string[][]> =>
  (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(line => line.split('\t').slice(0, -1))

const CURSOR_CONFIG = `{
    // My servers. Keep this comment.
    "mcpServers": {
        "other": { "command": "other-server", "args": [] }
    },
    "theme": "dark"
}
`

describe('connect.writers: the safe edit of a JSON config', () => {
  // jsonc-parser re-indents the lines next to an insert, as the settings editor of VS Code does. Each value, each
  // comment, and the indent of the file stay.
  it('adds the entry, keeps each other entry and each comment and the indent, and makes one backup', async () => {
    const { env, home } = await setup()
    const file = join(home, '.cursor', 'mcp.json')
    await mkdir(join(home, '.cursor'))
    await writeFile(file, CURSOR_CONFIG)
    await chmod(file, 0o600)
    const cursor = connectWriters(env).cursor
    expect(await cursor.state()).toBe(false)
    expect(await cursor.add(ADAPTER)).toEqual({ ok: true })
    const text = await readFile(file, 'utf8')
    expect(text).toContain('// My servers. Keep this comment.')
    expect(text).toMatch(/\n {8}"berberine": \{/u)
    expect(parseConfig(text)).toEqual({
      mcpServers: { other: { command: 'other-server', args: [] }, berberine: { command: ADAPTER, args: ['--app', 'cursor'] } },
      theme: 'dark',
    })
    expect(await cursor.state()).toBe(true)
    expect(await readFile(backupPath(file), 'utf8')).toBe(CURSOR_CONFIG)
    expect((await stat(file)).mode & 0o777).toBe(0o600)
  })

  it('keeps the first backup on a second add', async () => {
    const { env, home } = await setup()
    const file = join(home, '.cursor', 'mcp.json')
    await mkdir(join(home, '.cursor'))
    await writeFile(file, CURSOR_CONFIG)
    const cursor = connectWriters(env).cursor
    await cursor.add(ADAPTER)
    await cursor.add('/another/path/berberine-mcp')
    expect(await readFile(backupPath(file), 'utf8')).toBe(CURSOR_CONFIG)
    expect(await readFile(file, 'utf8')).toContain('/another/path/berberine-mcp')
  })

  it('makes a missing config and its folder, with no backup', async () => {
    const { env, home } = await setup()
    const file = join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    const claude = connectWriters(env)['claude-desktop']
    expect(await claude.add(ADAPTER)).toEqual({ ok: true })
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ mcpServers: { berberine: { command: ADAPTER, args: ['--app', 'claude-desktop'] } } })
    await expect(stat(backupPath(file))).rejects.toThrow()
  })

  it('leaves a file that does not parse byte for byte, and answers config-unreadable', async () => {
    const { env, home } = await setup()
    const file = join(home, '.copilot', 'mcp-config.json')
    await mkdir(join(home, '.copilot'))
    const broken = '{ "mcpServers": { "other": '
    await writeFile(file, broken)
    const outcome = await connectWriters(env).vscode.add(ADAPTER)
    expect(outcome).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await readFile(file, 'utf8')).toBe(broken)
    await expect(stat(backupPath(file))).rejects.toThrow()
  })

  it('removes only the entry berberine', async () => {
    const { env, home } = await setup()
    const file = join(home, '.cursor', 'mcp.json')
    await mkdir(join(home, '.cursor'))
    await writeFile(file, CURSOR_CONFIG)
    const cursor = connectWriters(env).cursor
    await cursor.add(ADAPTER)
    expect(await cursor.remove()).toEqual({ ok: true })
    const text = await readFile(file, 'utf8')
    expect(text).not.toContain('berberine')
    expect(text).toContain('// My servers. Keep this comment.')
    expect(parseConfig(text)).toEqual({ mcpServers: { other: { command: 'other-server', args: [] } }, theme: 'dark' })
    expect(await cursor.state()).toBe(false)
  })

  it('writes the VS Code entry with type stdio', async () => {
    const { env, home } = await setup()
    await connectWriters(env).vscode.add(ADAPTER)
    const parsed = JSON.parse(await readFile(join(home, '.copilot', 'mcp-config.json'), 'utf8')) as { mcpServers: Record<string, unknown> }
    expect(parsed.mcpServers.berberine).toEqual({ type: 'stdio', command: ADAPTER, args: ['--app', 'vscode'] })
  })
})

describe('connect.writers: the CLI writers', () => {
  it('runs claude mcp add with the user scope and the exact arguments', async () => {
    const { env, bin, log } = await setup()
    await stub(bin, 'claude', log)
    expect(await connectWriters(env)['claude-code'].add(ADAPTER)).toEqual({ ok: true })
    expect(await calls(log)).toEqual([['mcp', 'add', '--scope', 'user', 'berberine', '--', ADAPTER, '--app', 'claude-code']])
  })

  it('removes an old Claude Code entry before the add, and never edits ~/.claude.json', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'claude', log)
    const config = JSON.stringify({ mcpServers: { berberine: { command: 'old' }, other: { command: 'x' } } })
    await writeFile(join(home, '.claude.json'), config)
    const claude = connectWriters(env)['claude-code']
    expect(await claude.state()).toBe(true)
    expect(await claude.add(ADAPTER)).toEqual({ ok: true })
    expect((await calls(log)).map(call => call.slice(0, 2).join(' '))).toEqual(['mcp remove', 'mcp add'])
    expect(await readFile(join(home, '.claude.json'), 'utf8')).toBe(config)
  })

  it('runs codex mcp add and codex mcp remove, and reads the state from config.toml', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'codex', log)
    const codex = connectWriters(env).codex
    expect(await codex.add(ADAPTER)).toEqual({ ok: true })
    expect((await calls(log))[0]).toEqual(['mcp', 'add', 'berberine', '--', ADAPTER, '--app', 'codex'])
    // The CLI is the authority for a removal, also when the config shows no entry.
    expect(await codex.remove()).toEqual({ ok: true })
    expect((await calls(log))[1]).toEqual(['mcp', 'remove', 'berberine'])
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'config.toml'), `# keep\n[mcp_servers.berberine]\ncommand = "${ADAPTER}"\nargs = ["--app", "codex"]\n`)
    expect(await codex.state()).toBe(true)
    // An entry that already starts this adapter: the add changes nothing and runs no CLI.
    expect(await codex.add(ADAPTER)).toEqual({ ok: true })
    expect(await calls(log)).toHaveLength(2)
  })

  it('changes nothing for a missing CLI and answers cli-not-found with the exact command', async () => {
    const { env } = await setup()
    const outcome = await connectWriters({ ...env, path: '/nonexistent-folder' })['claude-code'].add(ADAPTER)
    expect(outcome).toMatchObject({ ok: false, code: 'cli-not-found', command: `claude mcp add --scope user berberine -- ${ADAPTER} --app claude-code` })
    if (outcome.ok) throw new Error('the add with no CLI answered ok')
    expect(outcome.message).toContain('claude is not on the PATH')
  })

  it('answers cli-failed with the exit code when the CLI fails', async () => {
    const { env, bin, log } = await setup()
    await stub(bin, 'codex', log, 3)
    const outcome = await connectWriters(env).codex.add(ADAPTER)
    expect(outcome).toMatchObject({ ok: false, code: 'cli-failed' })
    if (outcome.ok) throw new Error('the add of a failing CLI answered ok')
    expect(outcome.message).toContain('code 3')
  })
})

describe('connect.writers: review cases', () => {
  it.each([['null', 'null'], ['an array', '[]'], ['a string', '"x"']])('refuses mcpServers that is %s with config-unreadable and changes nothing', async (_name, value) => {
    const { env, home } = await setup()
    const file = join(home, '.cursor', 'mcp.json')
    await mkdir(join(home, '.cursor'))
    const text = `{ "mcpServers": ${value} }\n`
    await writeFile(file, text)
    const cursor = connectWriters(env).cursor
    expect(await cursor.add(ADAPTER)).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await cursor.remove()).toMatchObject({ ok: false, code: 'config-unreadable' })
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('edits the file that a linked config names, and keeps the link', async () => {
    const { env, home } = await setup()
    const dotfiles = join(home, 'dotfiles')
    await mkdir(dotfiles)
    await writeFile(join(dotfiles, 'cursor-mcp.json'), CURSOR_CONFIG)
    await mkdir(join(home, '.cursor'))
    await symlink(join(dotfiles, 'cursor-mcp.json'), join(home, '.cursor', 'mcp.json'))
    expect(await connectWriters(env).cursor.add(ADAPTER)).toEqual({ ok: true })
    expect((await lstat(join(home, '.cursor', 'mcp.json'))).isSymbolicLink()).toBe(true)
    expect(parseConfig(await readFile(join(dotfiles, 'cursor-mcp.json'), 'utf8'))?.mcpServers).toMatchObject({ berberine: { command: ADAPTER } })
  })

  it('refuses a link to a missing file with write-failed, and keeps the link', async () => {
    const { env, home } = await setup()
    await mkdir(join(home, '.cursor'))
    await symlink(join(home, 'missing.json'), join(home, '.cursor', 'mcp.json'))
    expect(await connectWriters(env).cursor.add(ADAPTER)).toMatchObject({ ok: false, code: 'write-failed' })
    expect((await lstat(join(home, '.cursor', 'mcp.json'))).isSymbolicLink()).toBe(true)
  })

  it('runs no CLI when the Claude Code entry already starts this adapter', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'claude', log)
    await writeFile(join(home, '.claude.json'), JSON.stringify({ mcpServers: { berberine: { type: 'stdio', command: ADAPTER, args: ['--app', 'claude-code'], env: {} } } }))
    expect(await connectWriters(env)['claude-code'].add(ADAPTER)).toEqual({ ok: true })
    expect(await calls(log)).toEqual([])
  })

  it('runs the Claude Code removal also when ~/.claude.json can not be read', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'claude', log)
    await writeFile(join(home, '.claude.json'), '{ "mcpServers": { "deepwi')
    expect(await connectWriters(env)['claude-code'].remove()).toEqual({ ok: true })
    expect(await calls(log)).toEqual([['mcp', 'remove', '--scope', 'user', 'berberine']])
  })

  it('names both commands when the CLI is missing and an old entry must go first', async () => {
    const { env, home } = await setup()
    await writeFile(join(home, '.claude.json'), JSON.stringify({ mcpServers: { berberine: { command: 'old' } } }))
    const outcome = await connectWriters({ ...env, path: '/nonexistent-folder' })['claude-code'].add(ADAPTER)
    expect(outcome).toMatchObject({
      ok: false,
      code: 'cli-not-found',
      command: `claude mcp remove --scope user berberine && claude mcp add --scope user berberine -- ${ADAPTER} --app claude-code`,
    })
  })

  it('answers ok when the CLI refuses a removal of an entry that is not there', async () => {
    const { env, bin, log } = await setup()
    await stub(bin, 'codex', log, 1)
    expect(await connectWriters(env).codex.remove()).toEqual({ ok: true })
  })

  it('keeps the CLI refusal of a removal when ~/.claude.json can not be read', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'claude', log, 1)
    await writeFile(join(home, '.claude.json'), '{ "mcpServers": { "deepwi')
    expect(await connectWriters(env)['claude-code'].remove()).toMatchObject({ ok: false, code: 'cli-failed' })
  })

  it('answers cli-not-found for a removal with no CLI when the config can not be read', async () => {
    const { env, home } = await setup()
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'config.toml'), '[mcp_servers.berberine\n')
    expect(await connectWriters({ ...env, path: '/nonexistent-folder' }).codex.remove()).toMatchObject({ ok: false, code: 'cli-not-found' })
  })

  it('answers ok for a removal with no CLI when the config has no entry', async () => {
    const { env } = await setup()
    expect(await connectWriters({ ...env, path: '/nonexistent-folder' }).codex.remove()).toEqual({ ok: true })
  })

  it('removes and adds again a Codex entry that starts this adapter but is off', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'codex', log)
    await mkdir(join(home, '.codex'))
    await writeFile(join(home, '.codex', 'config.toml'), `[mcp_servers.berberine]\ncommand = "${ADAPTER}"\nargs = ["--app", "codex"]\nenabled = false\n`)
    const codex = connectWriters(env).codex
    expect(await codex.state()).toBe(false)
    expect(await codex.add(ADAPTER)).toEqual({ ok: true })
    expect((await calls(log)).map(call => call.slice(0, 2).join(' '))).toEqual(['mcp remove', 'mcp add'])
  })

  it('reads config.toml in CODEX_HOME and .claude.json in CLAUDE_CONFIG_DIR', async () => {
    const { env, home, bin, log } = await setup()
    await stub(bin, 'claude', log)
    const codexHome = join(home, 'codex-home')
    const claudeConfigDir = join(home, 'claude-config')
    await mkdir(codexHome)
    await mkdir(claudeConfigDir)
    await writeFile(join(codexHome, 'config.toml'), `[mcp_servers.berberine]\ncommand = "${ADAPTER}"\nargs = ["--app", "codex"]\n`)
    await writeFile(join(claudeConfigDir, '.claude.json'), JSON.stringify({ mcpServers: { berberine: { command: ADAPTER, args: ['--app', 'claude-code'] } } }))
    const writers = connectWriters({ ...env, codexHome, claudeConfigDir })
    expect(await writers.codex.state()).toBe(true)
    expect(await writers['claude-code'].state()).toBe(true)
    expect(await connectWriters(env).codex.state()).toBe(false)
    // The entry in CLAUDE_CONFIG_DIR already starts this adapter: the add runs no CLI.
    expect(await writers['claude-code'].add(ADAPTER)).toEqual({ ok: true })
    expect(await calls(log)).toEqual([])
  })

  it('skips a PATH folder that is not absolute', async () => {
    const { env, bin, log } = await setup()
    await stub(bin, 'claude', log)
    expect(await connectWriters({ ...env, path: relative(process.cwd(), bin) })['claude-code'].detect()).toBe(false)
  })
})

describe('connect.writers: detect and preview', () => {
  it('finds an app bundle in the app roots and a CLI on the PATH', async () => {
    const { env, roots, bin, log } = await setup()
    const writers = connectWriters(env)
    expect(await writers.cursor.detect()).toBe(false)
    await mkdir(join(roots, 'Cursor.app'))
    expect(await writers.cursor.detect()).toBe(true)
    expect(await writers['claude-code'].detect()).toBe(false)
    await stub(bin, 'claude', log)
    expect(await writers['claude-code'].detect()).toBe(true)
  })

  it('finds Cursor by its new bundle name Grok Build', async () => {
    const { env, roots } = await setup()
    const cursor = connectWriters(env).cursor
    expect(await cursor.detect()).toBe(false)
    await mkdir(join(roots, 'Grok Build.app'))
    expect(await cursor.detect()).toBe(true)
  })

  it('previews the exact entry or the exact command', async () => {
    const { env } = await setup()
    const writers = connectWriters(env)
    expect(writers.cursor.configFile).toBe('~/.cursor/mcp.json')
    expect(writers.cursor.preview(ADAPTER)).toBe(`"mcpServers": { "berberine": {"command":"${ADAPTER}","args":["--app","cursor"]} }`)
    expect(writers['claude-code'].configFile).toBe('~/.claude.json')
    expect(writers.codex.configFile).toBe('~/.codex/config.toml')
    expect(writers['claude-code'].preview(ADAPTER)).toBe(`claude mcp add --scope user berberine -- ${ADAPTER} --app claude-code`)
    expect(writers.codex.preview('/path with space/berberine-mcp')).toBe("codex mcp add berberine -- '/path with space/berberine-mcp' --app codex")
  })
})
