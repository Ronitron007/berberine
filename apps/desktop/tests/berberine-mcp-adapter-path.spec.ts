/** The fixed path `$DSH_HOME/bin/berberine-mcp` (`connect.path`): script text, quoting through `sh`, mode, replace, asar, failure. */
import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { mcpAdapterPath, mcpAdapterScript, writeMcpAdapterScript } from '../src/berberine-mcp-adapter-path.ts'

const dirs: string[] = []
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }) })
async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'adapter-path-'))
  dirs.push(dir)
  return dir
}

describe.skipIf(process.platform === 'win32')('connect.path', () => {
  it('writes the exact script text', () => {
    expect(mcpAdapterScript('/h', '/app/bin', '/app/adapter.js')).toBe(
      "#!/bin/sh\nBERBERINE_HOME='/h' DSH_HOME='/h' ELECTRON_RUN_AS_NODE=1 exec '/app/bin' '/app/adapter.js' \"$@\"\n",
    )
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

  it('replaces an old script and leaves no temp file', async () => {
    const home = await temp()
    await mkdir(join(home, 'bin'))
    await writeFile(join(home, 'bin', 'berberine-mcp'), 'old', { mode: 0o600 })
    const written = await writeMcpAdapterScript(home, '/x', '/y')
    expect('path' in written).toBe(true)
    expect(await readFile(join(home, 'bin', 'berberine-mcp'), 'utf8')).toContain("exec '/x' '/y'")
    expect(await readdir(join(home, 'bin'))).toEqual(['berberine-mcp'])
  })

  it('returns an error instead of throwing when the write fails', async () => {
    const home = await temp()
    await writeFile(join(home, 'bin'), 'a file, not a folder')
    const written = await writeMcpAdapterScript(home, '/x', '/y')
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
    // The resolver gives the real path; on macOS the temporary folder is a link from /var to /private/var.
    expect(mcpAdapterPath(dsh)).toBe(realpathSync(join(unpacked, 'adapter.js')))
  })
})
