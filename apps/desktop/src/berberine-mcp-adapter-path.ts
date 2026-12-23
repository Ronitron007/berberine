import { existsSync } from 'node:fs'
import { chmod, mkdir, open, rename, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

export const MCP_ADAPTER_NAME = 'berberine-mcp'

function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

export function mcpAdapterScript(home: string, execPath: string, adapterPath: string): string {
  return `#!/bin/sh\nBERBERINE_HOME=${quote(home)} DSH_HOME=${quote(home)} ELECTRON_RUN_AS_NODE=1 exec ${quote(execPath)} ${quote(adapterPath)} "$@"\n`
}

export function mcpAdapterPath(dshDir: string): string {
  const packageJson = createRequire(join(dshDir, 'package.json')).resolve('@berberine/mcp/package.json')
  const path = join(dirname(packageJson), 'lib', 'adapter.js')
  const physical = path.replace(/([\\/])app\.asar(?=[\\/])/u, '$1app.asar.unpacked')
  if (!existsSync(physical)) throw new Error(`the MCP adapter is missing: ${physical}`)
  return physical
}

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
