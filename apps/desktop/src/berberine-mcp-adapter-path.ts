/**
 * berberine: the fixed path of the stdio adapter `$DSH_HOME/bin/berberine-mcp` (`connect.path`).
 * Electron main writes it at each start. It is a shell script with mode 0755 that starts `lib/adapter.js` of
 * `@berberine/mcp` on the current app binary with `ELECTRON_RUN_AS_NODE=1`, and with the home of the app in `BERBERINE_HOME`
 * and `DSH_HOME`, so a `BERBERINE_HOME` of the chat app can not name another home.
 * Each chat app entry names this path, so a move of the app breaks no entry after the next start of the app.
 */
import { existsSync } from 'node:fs'
import { chmod, mkdir, open, rename, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/** The file name of the fixed path under `$DSH_HOME/bin`. */
export const MCP_ADAPTER_NAME = 'berberine-mcp'

/** One shell word in single quotes; a `'` becomes `'\''`. */
function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

/** The text of the script: LF line ends, every path in single quotes. */
export function mcpAdapterScript(home: string, execPath: string, adapterPath: string): string {
  return `#!/bin/sh\nBERBERINE_HOME=${quote(home)} DSH_HOME=${quote(home)} ELECTRON_RUN_AS_NODE=1 exec ${quote(execPath)} ${quote(adapterPath)} "$@"\n`
}

/**
 * The physical path of `lib/adapter.js` of `@berberine/mcp`, resolved from the dsh project of the app. A path inside
 * `app.asar` is re-anchored to `app.asar.unpacked` (the rule of `physicalPath` in `berberine/mcp/src/creation.ts`).
 * @throws when the file does not exist.
 */
export function mcpAdapterPath(dshDir: string): string {
  const packageJson = createRequire(join(dshDir, 'package.json')).resolve('@berberine/mcp/package.json')
  const path = join(dirname(packageJson), 'lib', 'adapter.js')
  const physical = path.replace(/([\\/])app\.asar(?=[\\/])/u, '$1app.asar.unpacked')
  if (!existsSync(physical)) throw new Error(`the MCP adapter is missing: ${physical}`)
  return physical
}

/**
 * Write `<home>/bin/berberine-mcp` in one rename: an exclusive temp file beside the target, mode 0755, then rename.
 * @returns the path, or the error; it never throws, so the app starts anyway.
 */
export async function writeMcpAdapterScript(
  home: string,
  execPath: string,
  adapterPath: string,
): Promise<{ path: string } | { error: Error }> {
  const dir = join(home, 'bin')
  const target = join(dir, MCP_ADAPTER_NAME)
  const temp = join(dir, `.${MCP_ADAPTER_NAME}.${String(process.pid)}.${Math.random().toString(36).slice(2)}.tmp`)
  let created = false
  try {
    await mkdir(dir, { recursive: true })
    const file = await open(temp, 'wx', 0o755)
    created = true
    try {
      await file.writeFile(mcpAdapterScript(home, execPath, adapterPath))
    } finally {
      await file.close()
    }
    await chmod(temp, 0o755)
    await rename(temp, target)
    return { path: target }
  } catch (error) {
    if (created) await unlink(temp).catch(() => undefined)
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }
}
