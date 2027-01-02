import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { mcpAdapterPath, writeMcpAdapterScript } from '../src/berberine-mcp-adapter-path.ts'

const dirs: string[] = []
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }) })
async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'adapter-path-'))
  dirs.push(dir)
  return dir
}

async function appThatSays(path: string, word: string): Promise<void> {
  await writeFile(path, `#!/bin/sh\nprintf '${word}'\nprintf ' [%s]' "$@"\n`)
  await chmod(path, 0o755)
}

async function startFile(home: string, bin: string): Promise<string> {
  const written = await writeMcpAdapterScript(home, bin, 'adapter.js')
  if (!('path' in written)) throw written.error
  return written.path
}

describe.skipIf(process.platform === 'win32')('connect.path', () => {
  it('never starts an app that was put in its place, and says what to do', async () => {
    const home = await temp()
    const bin = join(home, 'berberine')
    await appThatSays(bin, 'old')
    const start = await startFile(home, bin)
    expect(execFileSync(start, ['--app', 'cursor'], { encoding: 'utf8' })).toBe('old [adapter.js] [--app] [cursor]')

    await rename(bin, join(home, 'the old app'))
    await appThatSays(bin, 'half copied')
    const run = spawnSync(start, [], { encoding: 'utf8', env: { ...process.env, BERBERINE_ADAPTER_WAITED: '60' } })
    expect(run.status).toBe(1)
    expect(run.stdout).toBe('')
    expect(run.stderr).toContain('Open berberine one time')
  })

  it.each(['60', '99'])('gives up when it waited %s seconds', async (waited) => {
    const home = await temp()
    const bin = join(home, 'berberine')
    await appThatSays(bin, 'old')
    const start = await startFile(home, bin)
    await rm(bin)
    expect(spawnSync(start, [], { env: { ...process.env, BERBERINE_ADAPTER_WAITED: waited } }).status).toBe(1)
  })

  it('runs an app behind a link', async () => {
    const home = await temp()
    const bin = join(home, 'berberine')
    await appThatSays(join(home, 'real'), 'linked')
    await symlink(join(home, 'real'), bin)
    expect(execFileSync(await startFile(home, bin), { encoding: 'utf8', timeout: 5000 })).toBe('linked [adapter.js]')
  })

  it.each(['', 'a[$(touch ran)]'])('waits while the app is replaced, then starts the new one with its input (counter %j)', async (counter) => {
    const home = await temp()
    const bin = join(home, 'berberine')
    await appThatSays(bin, 'old')
    const start = await startFile(home, bin)
    await rename(bin, join(home, 'the old app'))
    await appThatSays(bin, 'half copied')

    const child = spawn(start, ['--app', "it's cursor"], { cwd: home, env: { ...process.env, BERBERINE_ADAPTER_WAITED: counter } })
    let out = ''
    child.stdout.on('data', (chunk: Buffer) => { out += chunk.toString() })
    const ended = new Promise<number | null>((done) => { child.once('close', done) })
    child.stdin.end('first line')
    await delay(1500)
    expect([child.exitCode, out]).toEqual([null, ''])

    await writeFile(join(home, 'new app'), '#!/bin/sh\nprintf \'new\'\nprintf \' [%s]\' "$@"\ncat\n')
    await chmod(join(home, 'new app'), 0o755)
    await rename(join(home, 'new app'), bin)
    await startFile(home, bin)
    expect(await ended).toBe(0)
    expect(out).toBe("new [adapter.js] [--app] [it's cursor]first line")
    expect(await readdir(home)).not.toContain('ran')
  })

  it('quotes paths with spaces and quotes, run through sh with a stub binary', async () => {
    const dir = await temp()
    const home = join(dir, "it's home")
    const bin = join(dir, 'my app', "bin 'x'")
    await mkdir(join(dir, 'my app'), { recursive: true })
    await writeFile(bin, '#!/bin/sh\nprintf "%s|%s|%s\\n" "$DSH_HOME" "$ELECTRON_RUN_AS_NODE" "$*"\n')
    await chmod(bin, 0o755)
    const written = await writeMcpAdapterScript(home, bin, "/a b/'adapter'.js")
    if (!('path' in written)) throw written.error
    expect((await stat(written.path)).mode & 0o777).toBe(0o755)
    const out = execFileSync(written.path, ['--app', 'cursor'], { encoding: 'utf8' })
    expect(out).toBe(`${home}|1|/a b/'adapter'.js --app cursor\n`)
  })

  it('starts the native connector, and the old one when the native one cannot start or BERBERINE_ADAPTER is node', async () => {
    const home = await temp()
    const bin = join(home, 'berberine')
    await appThatSays(bin, 'old')
    const native = join(home, "it's native")
    await writeFile(native, '#!/bin/sh\n[ "$1" = --check ] && exit 0\nprintf \'native %s\' "$BERBERINE_HOME"\nprintf \' [%s]\' "$@"\ncat\n')
    await chmod(native, 0o755)
    const written = await writeMcpAdapterScript(home, bin, 'adapter.js', native)
    if (!('path' in written)) throw written.error
    const run = (env: Record<string, string> = {}) =>
      execFileSync(written.path, ['--app', 'cursor'], { encoding: 'utf8', input: ' first line', env: { ...process.env, ...env } })
    expect(run()).toBe(`native ${home} [--app] [cursor] first line`)
    expect(run({ BERBERINE_ADAPTER: 'node' })).toBe('old [adapter.js] [--app] [cursor]')
    await writeFile(native, '#!/bin/sh\nexit 1\n')
    expect(run()).toBe('old [adapter.js] [--app] [cursor]')
    await rm(native)
    expect(run()).toBe('old [adapter.js] [--app] [cursor]')
  })

  it('replaces an old script and leaves no temp file', async () => {
    const home = await temp()
    await mkdir(join(home, 'bin'))
    await writeFile(join(home, 'bin', 'berberine-mcp'), 'old', { mode: 0o600 })
    const written = await writeMcpAdapterScript(home, process.execPath, '/y')
    expect('path' in written).toBe(true)
    expect(await readFile(join(home, 'bin', 'berberine-mcp'), 'utf8')).toContain(`exec '${process.execPath}' '/y'`)
    expect(await readdir(join(home, 'bin'))).toEqual(['berberine-mcp'])
  })

  it('returns an error instead of throwing when the write fails', async () => {
    const home = await temp()
    await writeFile(join(home, 'bin'), 'a file, not a folder')
    const written = await writeMcpAdapterScript(home, process.execPath, '/y')
    expect('error' in written).toBe(true)
  })

  it('re-anchors app.asar to app.asar.unpacked and requires the file', async () => {
    const dir = await temp()
    const dsh = join(dir, 'app.asar', 'dsh')
    const pkg = join(dsh, 'node_modules', '@berberine', 'mcp')
    await mkdir(join(pkg, 'lib'), { recursive: true })
    await writeFile(join(dsh, 'package.json'), '{"name":"dsh"}')
    await writeFile(join(pkg, 'package.json'), '{"name":"@berberine/mcp","exports":{"./package.json":"./package.json"}}')
    expect(() => mcpAdapterPath(dsh)).toThrow(/app\.asar\.unpacked/)
    const unpacked = join(dir, 'app.asar.unpacked', 'dsh', 'node_modules', '@berberine', 'mcp', 'lib')
    await mkdir(unpacked, { recursive: true })
    await writeFile(join(unpacked, 'adapter.js'), '')
    expect(mcpAdapterPath(dsh)).toBe(realpathSync(join(unpacked, 'adapter.js')))
  })
})
