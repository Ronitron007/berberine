declare module 'node:os' {
  export function homedir(): string
}
declare module 'node:path' {
  export function join(...parts: string[]): string
}
declare module 'node:fs/promises' {
  export function mkdir(path: string, options: { recursive: true, mode: number }): Promise<string | undefined>
  export function readdir(path: string): Promise<string[]>
  export function readFile(path: string): Promise<Bytes>
  export function rm(path: string, options: { force: true }): Promise<void>
  export function writeFile(path: string, bytes: Uint8Array, options: { mode: number }): Promise<void>
}
type Bytes = Uint8Array & { toString(encoding: 'base64'): string }
declare const Buffer: { from(text: string, encoding: 'base64'): Bytes }
declare const process: { readonly env: Record<string, string | undefined> }
