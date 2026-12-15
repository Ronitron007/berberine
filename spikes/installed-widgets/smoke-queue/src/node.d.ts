/**
 * The Node built-ins that the smoke queue uses. The type gate of `widget_install` runs with no `@types/node`, and
 * esbuild keeps each `node:` import as an import of the host. These declarations type only the calls of this bundle.
 */
declare module 'node:child_process' {
  export interface ExecError extends Error { code?: number | string | null, killed?: boolean }
  export function execFile(
    file: string,
    args: readonly string[],
    options: { timeout?: number, maxBuffer?: number, encoding: 'utf8' },
    callback: (error: ExecError | null, stdout: string, stderr: string) => void,
  ): unknown
}

declare module 'node:fs/promises' {
  export interface Stats { ino: number, birthtimeMs: number, isDirectory(): boolean }
  export function stat(path: string): Promise<Stats>
  export function mkdir(path: string): Promise<string | undefined>
  export function rmdir(path: string): Promise<void>
  export function unlink(path: string): Promise<void>
  export function writeFile(path: string, data: string): Promise<void>
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
}
