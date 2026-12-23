/**
 * The cases of `widget_turn_on` for a widget that does not start (`widget_reach.turn_on`), for tools/widgets-mcp.mjs. That
 * check imports this file and passes its helpers in, so this file runs nothing by itself.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { legacyTemplateText } from './fixtures/legacy-widget-template.mjs'

const REASON = 'the check stops this start'
/** The limit of `berberine/mcp/src/reach.ts` (TURN_ON_LIMIT_MS), with time for the answer. */
const ANSWER_MS = 25_000

/** The template widget with the statement `fault` at its start. It acts only while the host has the key `reachFault`: the gates have no key. */
function source(slug, title, fault) {
  const text = legacyTemplateText(slug, title)
  const out = text.replace('export function apply(ctx: WidgetContext): void {\n', `export async function apply(ctx: WidgetContext): Promise<void> {\n  ${fault}\n`)
  if (out === text) throw new Error('the template has no apply line')
  return out
}

/** @param {object} t client and body (MCP), check, main (an action of main), inspector (code in the host), and work, a new folder */
export async function reachStartPart({ client, body, check, main, inspector, work }) {
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const slug = 'reach-start'
  const install = (text) => {
    mkdirSync(join(work, 'src'), { recursive: true })
    writeFileSync(join(work, 'src', 'index.ts'), text)
    return tool('widget_install', { dir: work })
  }
  const status = async () => (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === slug)

  const first = await install(source(slug, 'Reach throws', `if ('reachFault' in globalThis) throw new Error('${REASON}')`))
  await main('turnOff', { slug })
  await inspector.run('globalThis.reachFault = true')
  const thrown = await tool('widget_turn_on', { slug })
  const failed = await status()
  await inspector.run('delete globalThis.reachFault')
  check('widget_turn_on of a widget whose apply throws gives widget-failed with the reason of the widget and a next step to fix the source',
    first.body?.application === 'applied' && thrown.isError && thrown.body?.error?.code === 'widget-failed' && thrown.body.error.message.includes(REASON)
      && /widget_reload/.test(thrown.body.error.nextStep ?? '') && /widget_install/.test(thrown.body.error.nextStep) && failed?.status === 'failed',
    JSON.stringify({ first: first.body?.error ?? first.body?.application, thrown: thrown.body, failed }))

  const fixed = await install(source(slug, 'Reach waits', 'await (globalThis as { reachFault?: Promise<void> }).reachFault'))
  const fixedRow = await status()
  check('after that failed Turn on, a reinstall of the fixed source comes up on', fixed.body?.application === 'applied' && fixed.body.turnedOff === undefined && fixedRow?.status === 'on',
    JSON.stringify({ fixed: fixed.body?.error ?? fixed.body?.turnedOff ?? fixed.body?.application, fixedRow }))

  await main('turnOff', { slug })
  await inspector.run('globalThis.reachFault = new Promise((resolve) => { globalThis.reachEnd = resolve })')
  const from = Date.now()
  const waited = await tool('widget_turn_on', { slug })
  const ms = Date.now() - from
  check('widget_turn_on of a widget whose apply never ends answers in its time limit with timeout and a next step to call widget_list',
    waited.isError && waited.body?.error?.code === 'timeout' && ms <= ANSWER_MS && /widget_list/.test(waited.body.error.nextStep ?? ''), JSON.stringify({ ms, waited: waited.body }))

  await inspector.run('globalThis.reachEnd(); delete globalThis.reachFault; delete globalThis.reachEnd')
  let late
  for (let i = 0; i < 50 && late?.status !== 'on'; i += 1) {
    await new Promise((resolve) => { setTimeout(resolve, 200) })
    late = await status()
  }
  check('after that answer, the Turn on goes on: when the start ends, the widget is on', late?.status === 'on', JSON.stringify(late))
  await tool('widget_remove', { slug })
}
