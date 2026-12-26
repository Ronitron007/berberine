export const OMITTED_PARTS: readonly { readonly part: string; readonly pattern: RegExp }[]

export function omittedPart(path: string): string | undefined
