declare module 'node:child_process' {
  export function execFile(file: string, args: readonly string[], options: { timeout?: number }, callback: (error: Error | null) => void): unknown
}
declare module 'node:fs/promises' {
  export interface Dirent { name: string, isFile(): boolean, isDirectory(): boolean }
  export interface FileHandle {
    read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{ bytesRead: number }>
    stat(): Promise<{ size: number }>
    close(): Promise<void>
  }
  export function stat(path: string): Promise<{ size: number, mtimeMs: number }>
  export function readdir(path: string, options: { withFileTypes: true }): Promise<Dirent[]>
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function open(path: string, flags: 'r'): Promise<FileHandle>
}
declare module 'node:os' { export function homedir(): string }
declare module 'node:path' {
  export function join(...parts: string[]): string
  export function basename(path: string): string
}
