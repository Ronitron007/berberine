declare module 'node:child_process' {
  export function execFile(file: string, args: readonly string[], options: { timeout?: number }, callback: (error: Error | null) => void): unknown
}
