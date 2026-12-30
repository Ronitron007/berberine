declare module 'node:worker_threads' {
  export const isMainThread: boolean
  export const workerData: unknown
  interface Port { postMessage(message: unknown): void, on(event: 'message', listener: (message: never) => void): void }
  export const parentPort: Port | null
  export class Worker {
    constructor(file: string, options: { workerData: unknown })
    postMessage(message: unknown): void
    unref(): void
    terminate(): Promise<number>
    on(event: 'message', listener: (message: never) => void): void
    on(event: 'error', listener: (error: Error) => void): void
    on(event: 'exit', listener: () => void): void
  }
}
declare module 'node:child_process' {
  export function execFile(file: string, args: readonly string[], options: { timeout: number }, done: (error: Error | null) => void): void
}
declare module 'node:crypto' {
  export function createHash(kind: 'sha256'): { update(text: string): { digest(form: 'hex'): string } }
}
declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function readFileSync(path: string): Uint8Array<ArrayBuffer>
}
declare module 'node:fs/promises' {
  export function mkdir(path: string, options: { recursive: true }): Promise<unknown>
  export function readFile(path: string): Promise<Uint8Array & { toString(encoding: 'base64'): string }>
  export function rename(from: string, to: string): Promise<void>
  export function rm(path: string, options: { recursive: true, force: true }): Promise<void>
  export function writeFile(path: string, data: string | Uint8Array): Promise<void>
}
declare module 'node:os' {
  export function homedir(): string
}
declare module 'node:path' {
  export function join(...parts: string[]): string
}
declare module 'node:url' {
  export function fileURLToPath(url: string): string
}
declare const process: { readonly pid: number, readonly env: Record<string, string | undefined> }
