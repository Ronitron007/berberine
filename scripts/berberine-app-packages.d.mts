export function packageOfPath(path: string): string

export function installedPackages(modules: string): Map<string, string[]>

export function traceAppPackages(runtime: string, target: { platform: string; arch: string }): Promise<{
  kept: Set<string>
  missing: string[]
  unused: string[]
}>
