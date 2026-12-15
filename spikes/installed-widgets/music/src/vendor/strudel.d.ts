/** The types of the few names that the host half uses by name. The evaluator gets the rest as a plain scope. */
export function parse(code: string, options: Record<string, unknown>): { type: string, start: number, end: number, [key: string]: unknown }
export function isPattern(value: unknown): boolean
export function stack(...patterns: unknown[]): unknown
export function miniAllStrings(): void
