export interface ParseMeta { incomplete: boolean, unresolved: string[], errors: { code: string, message: string, severity?: string }[] }
export interface ParseResult { root: unknown, meta: ParseMeta, queryStatements: unknown[], mutationStatements: unknown[] }
export function createParser(schema: object, root: string): { parse(text: string): ParseResult }
export function mergeStatements(base: string, change: string): string
