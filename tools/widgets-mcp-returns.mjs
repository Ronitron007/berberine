/**
 * contract.returns over MCP, for tools/widgets-mcp.mjs and tools/widgets-create.mjs, on the widget of
 * tools/fixtures/returns-widget.mjs: the refusal of the gate `output`, the output schemas in `widget_describe`, and a
 * mutation whose result does not match its schema.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { RETURNS, RETURNS_DEFS, returnsSource, UNKNOWN_ACTION } from './fixtures/returns-widget.mjs'

/** `tool` calls one MCP tool and gives `{ isError, body }`. `dir` is a new folder for the widget. */
export async function returnsPart({ tool, check, dir }) {
  const slug = 'returns-check'
  const source = (text) => { mkdirSync(join(dir, 'src'), { recursive: true }); writeFileSync(join(dir, 'src', 'index.ts'), text) }

  source(returnsSource(slug, UNKNOWN_ACTION))
  const refusal = (await tool('widget_install', { dir })).body?.error
  check('contract.returns: the gate output refuses an action whose result holds unknown, with its name, the path of the field, and a next step',
    refusal?.code === 'gate-failed' && refusal.gate === 'output' && refusal.diagnostics?.some((line) => line.endsWith('action raw: result.rows[] is unknown')) && refusal.nextStep?.includes('return type'), JSON.stringify(refusal))

  source(returnsSource(slug))
  const installed = await tool('widget_install', { dir })
  const contract = (await tool('widget_describe', { slug })).body
  const returns = Object.fromEntries((contract?.actions ?? []).map((action) => [action.name, action.returns]))
  check('contract.returns: widget_describe gives the output schema of an object, a Promise, a union, and the state type',
    !installed.isError && isDeepStrictEqual(returns, RETURNS) && isDeepStrictEqual(contract?.$defs, RETURNS_DEFS), JSON.stringify(installed.body?.error ?? contract))

  const state = async () => (await tool('widget_changes', { slug })).body
  const before = await state()
  const lie = await tool('widget_call', { slug, action: 'lie', requestId: 'returns-1' })
  const after = await state()
  check('contract.returns: a mutation that writes and then gives a result that does not match gives bad-result with a next step, and stores nothing',
    lie.isError && lie.body?.error?.code === 'bad-result' && typeof lie.body.error.nextStep === 'string' && after?.rev === before?.rev && after?.state?.count === 0, JSON.stringify({ lie: lie.body, before, after }))
  const add = await tool('widget_call', { slug, action: 'add', requestId: 'returns-2' })
  check('contract.returns: a mutation whose result matches stores its write', !add.isError && add.body?.result?.count === 1 && (await state())?.state?.count === 1, JSON.stringify(add.body))
  await tool('widget_remove', { slug })
}
