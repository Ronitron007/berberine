/**
 * The Node built-ins that ask uses. The type gate of `widget_install` runs with no `@types/node`, and esbuild keeps each
 * `node:` import as an import of the host. These declarations type only the calls of this bundle.
 */
declare const process: {
  readonly platform: string
}

declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: readonly string[],
    options: { timeout?: number },
    callback: (error: Error | null) => void,
  ): unknown
}
