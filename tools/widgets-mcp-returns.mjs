/**
 * contract.returns over MCP, for tools/widgets-mcp.mjs and tools/widgets-create.mjs, on the widget of
 * tools/fixtures/returns-widget.mjs: the refusal of the gate `output`, the output schemas in `widget_describe`, and a
 * warning of a mutation whose result does not match its schema.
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
  const lie = await tool('widget_call', { slug, action: 'lie', requestId: 'returns-1' })
  check('contract.returns: a mutation whose result does not match stores its write and gives its result, with a warning that names the action, the field, and a next step',
    !lie.isError && lie.body?.result?.count === 'many' && lie.body.warning?.action === 'lie' && lie.body.warning.field === 'result.count' && typeof lie.body.warning.nextStep === 'string' && (await state())?.state?.count === 100, JSON.stringify(lie.body))
  const add = await tool('widget_call', { slug, action: 'add', requestId: 'returns-2' })
  check('contract.returns: a mutation whose result matches has no warning', !add.isError && add.body?.result?.count === 101 && add.body.warning === undefined, JSON.stringify(add.body))
  await tool('widget_remove', { slug })
}
