/**
 * The Node built-ins that the tracker uses. The type gate of `widget_install` runs with no `@types/node`, and esbuild
 * keeps each `node:` import as an import of the host. These declarations type only the calls of this bundle.
 */
declare const process: {
  readonly env: Record<string, string | undefined>
  readonly platform: string
}

declare module 'node:child_process' {
  export interface ExecError extends Error { code?: number | string | null, killed?: boolean }
  export function execFile(
    file: string,
    args: readonly string[],
    options: { cwd?: string, env?: Record<string, string | undefined>, timeout?: number, maxBuffer?: number, windowsHide?: boolean, encoding: 'utf8' },
    callback: (error: ExecError | null, stdout: string, stderr: string) => void,
  ): unknown
}

declare module 'node:fs' {
  export const constants: { readonly X_OK: number }
  export interface FSWatcher {
    close(): void
    on(event: 'error', listener: (error: Error) => void): FSWatcher
  }
  export function watch(folder: string, listener: (type: string, file: string | null) => void): FSWatcher
}

declare module 'node:fs/promises' {
  export interface Stats { size: number, mtimeMs: number, mode: number, isFile(): boolean, isDirectory(): boolean }
  export interface Dirent { name: string, isFile(): boolean, isDirectory(): boolean }
  export interface FileHandle {
    read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>
    close(): Promise<void>
  }
  export function access(path: string, mode?: number): Promise<void>
  export function stat(path: string): Promise<Stats>
  export function readdir(path: string, options: { withFileTypes: true }): Promise<Dirent[]>
  export function statfs(path: string): Promise<{ bavail: number, bsize: number }>
  export function mkdir(path: string, options?: { recursive?: boolean }): Promise<string | undefined>
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function writeFile(path: string, text: string, options?: { mode?: number }): Promise<void>
  export function realpath(path: string): Promise<string>
  export function chmod(path: string, mode: number): Promise<void>
  export function rename(from: string, to: string): Promise<void>
  export function unlink(path: string): Promise<void>
  export function open(path: string, flags: 'r'): Promise<FileHandle>
}

declare module 'node:os' {
  export function homedir(): string
}

declare module 'node:path' {
  export const delimiter: string
  export function join(...parts: string[]): string
  export function resolve(...parts: string[]): string
  export function relative(from: string, to: string): string
  export function isAbsolute(path: string): boolean
  export function basename(path: string): string
  export function dirname(path: string): string
}
