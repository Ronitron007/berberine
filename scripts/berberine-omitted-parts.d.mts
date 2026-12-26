export const OMITTED_PARTS: readonly { readonly part: string; readonly pattern: RegExp }[]

export const OMITTED_PACKAGES: ReadonlySet<string>

export function omittedPart(path: string): string | undefined
