import { existsSync } from 'node:fs'
import { chmod, mkdir, open, rename, stat, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

export const MCP_ADAPTER_NAME = 'berberine-mcp'

function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

const WAIT_SECONDS = 60

export interface McpAdapterTarget {
  home: string
  execPath: string
  execInode: string
  adapterPath: string
  nativePath?: string | undefined
}

function nativeStart(path: string): string {
  return `if [ "\${BERBERINE_ADAPTER:-}" != node ] && ${quote(path)} --check </dev/null >/dev/null 2>&1; then
  exec ${quote(path)} "$@"
fi
`
}

export function mcpAdapterScript({ home, execPath, execInode, adapterPath, nativePath }: McpAdapterTarget): string {
  return `#!/bin/sh
case "\${BERBERINE_ADAPTER_WAITED:-}" in
  [1-9]|[1-9][0-9]) waited=$BERBERINE_ADAPTER_WAITED ;;
  *) waited=0 ;;
esac
case "$(/bin/ls -diL ${quote(execPath)} 2>/dev/null)" in
  '${execInode} '*) ;;
  *)
    if [ "$waited" -ge ${String(WAIT_SECONDS)} ]; then
      echo 'berberine was moved or replaced. Open berberine one time, then connect again.' >&2
      exit 1
    fi
    /bin/sleep 1
    BERBERINE_ADAPTER_WAITED=$((waited + 1)) exec ${quote(mcpAdapterScriptPath(home))} "$@"
    ;;
esac
unset BERBERINE_ADAPTER_WAITED
export BERBERINE_HOME=${quote(home)} DSH_HOME=${quote(home)}
${nativePath === undefined ? '' : nativeStart(nativePath)}ELECTRON_RUN_AS_NODE=1 exec ${quote(execPath)} ${quote(adapterPath)} "$@"
`
}

function mcpAdapterScriptPath(home: string): string {
  return join(home, 'bin', MCP_ADAPTER_NAME)
}

export function mcpConnectorPath(resourcesPath: string): string {
  return join(resourcesPath, 'runtime', 'mcp', MCP_ADAPTER_NAME)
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
  nativePath?: string,
): Promise<{ path: string } | { error: Error }> {
  const target = mcpAdapterScriptPath(home)
  const dir = dirname(target)
  const temp = join(dir, `.${MCP_ADAPTER_NAME}.${String(process.pid)}.${Math.random().toString(36).slice(2)}.tmp`)
  let created = false
  try {
    const { ino } = await stat(execPath, { bigint: true })
    await mkdir(dir, { recursive: true })
    const file = await open(temp, 'wx', 0o755)
    created = true
    try {
      await file.writeFile(mcpAdapterScript({ home, execPath, execInode: String(ino), adapterPath, nativePath }))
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
