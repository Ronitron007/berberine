export function packageOfPath(path: string): string

export function installedPackages(modules: string): Map<string, string[]>

export function traceImports(root: string, entryPoints: string[], platform: 'node' | 'browser'): Promise<Set<string>>

export function traceAppPackages(runtime: string, target: { platform: string; arch: string }): Promise<{
  needed: Set<string>
  missing: string[]
  unused: string[]
}>
