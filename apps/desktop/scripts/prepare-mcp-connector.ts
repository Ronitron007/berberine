import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const SOURCES = join(import.meta.dirname, '..', '..', '..', 'berberine', 'mcp', 'native')

export function prepareMcpConnector(destination: string, arch: 'arm64' | 'x64', minimumVersion: string): string {
  const output = join(destination, 'berberine-mcp')
  mkdirSync(destination, { recursive: true })
  const sources = readdirSync(SOURCES).filter(name => name.endsWith('.swift')).map(name => join(SOURCES, name))
  execFileSync('xcrun', ['swiftc', '-Osize', '-whole-module-optimization', '-warnings-as-errors',
    '-target', `${arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macosx${minimumVersion}`, ...sources, '-o', output], { stdio: 'inherit' })
  return output
}
