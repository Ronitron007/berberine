declare module 'node:child_process' {
  export function execFile(file: string, args: readonly string[], options: { env: Record<string, string | undefined>, timeout: number, maxBuffer: number }, callback: (error: Error | null, stdout: string) => void): unknown
}
declare module 'node:os' { export function homedir(): string }
declare module 'node:path' { export function join(...parts: string[]): string }
declare const process: { readonly execPath: string, readonly env: Record<string, string | undefined> }
