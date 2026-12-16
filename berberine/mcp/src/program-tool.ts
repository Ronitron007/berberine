/**
 * Live OpenUI program patching helper (`mergeStatements` via `@openuidev/lang-core`)
 * and `widget_set_program` registration for `@berberine/mcp`.
 * @module @berberine/mcp/program-tool
 */
import { createRequire } from 'node:module'
import type { CallToolResult, McpServer, ServerContext, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import { z } from 'zod'

export type MergeStatementsFn = (existing: string, patch: string) => string

/** Input schema of `widget_set_program`. */
export const setProgramInput = z.object({
  slug: z.string(),
  text: z.string().min(1),
  patch: z.boolean().optional(),
})

/** Resolve `@openuidev/lang-core`'s `mergeStatements` through `@berberine/shell`. */
export function resolveMergeStatements(): MergeStatementsFn {
  const require = createRequire(import.meta.url)
  const shellRequire = createRequire(require.resolve('@berberine/shell/package.json'))
  const mod = shellRequire('@openuidev/lang-core') as { mergeStatements?: MergeStatementsFn }
  if (typeof mod.mergeStatements !== 'function') throw new Error('openui lang-core has no mergeStatements')
  return mod.mergeStatements
}

/** Register `widget_set_program` on an MCP server instance. */
export function registerSetProgramTool(options: {
  mcp: McpServer
  widgets: {
    getProgram(slug: string): { rev: number, text: string, catalog: string }
    setProgram(slug: string, text: string, opts?: { by?: string }): Promise<{ rev: number }>
  }
  merge: MergeStatementsFn
  agentId: string
  mainSlug: string
  unknownWidget: (slug: string) => Error
  lenient: (schema: z.ZodType) => StandardSchemaWithJSON<unknown, unknown>
  tool: <S extends z.ZodType>(
    schema: S,
    run: (input: z.infer<S>, signal: AbortSignal) => Record<string, unknown> | Promise<Record<string, unknown>>,
  ) => (input: unknown, context: ServerContext) => Promise<CallToolResult>
}): void {
  const { mcp, widgets, merge, agentId, mainSlug, unknownWidget, lenient, tool } = options
  mcp.registerTool('widget_set_program', {
    description: 'Replace or statement-patch the live OpenUI program text of a widget without reinstalling it. With patch true, merges statements by name via @openuidev/lang-core mergeStatements (set a statement to null to remove it).',
    inputSchema: lenient(setProgramInput),
  }, tool(setProgramInput, async ({ slug, text, patch }) => {
    if (slug === mainSlug) throw unknownWidget(slug)
    const current = widgets.getProgram(slug)
    const nextText = patch === true ? merge(current.text, inputText(text)) : text
    const { rev } = await widgets.setProgram(slug, nextText, { by: agentId })
    return { slug, programRev: rev, patched: patch === true, text: nextText }
  }))
}

const inputText = (text: string): string => text
