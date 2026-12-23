/**
 * agent_fixes.answers over MCP, for tools/widgets-mcp.mjs: the errors, the dropped fields, a wait that can not end, the
 * hint about listening, the text at connect, the next step of a drawing that the user does not see, the meaning of `by`,
 * and the shorter contract. The stale page is in tools/widgets-main-stale.mjs, and `widget-failed` in
 * tools/widgets-main-reach.mjs, because they need a page build and a quarantine. This module is not a check by itself.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { slotGateSource } from './fixtures/slot-gate-widget.mjs'

const SLUG = 'answers-check'
const SLOT = 'answers-slot'
const HANDLER_STEP = 'The action stored nothing. If the message says what to change, change it and call again. If not, tell the user the message.'

/** A widget with an action for each kind of args: with a default, loose, larger than the limit, and one that only the page calls. */
const SOURCE = `import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

interface State { count: number }

export const name = 'widget-${SLUG}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${SLUG}',
    title: 'Answers',
    about: 'A widget for a check of berberine.',
    program: 'root = Card([])',
    initialState: { count: 0 } as State,
    actions: [
      { name: 'get', kind: 'query', description: 'Give the count.', handler: (_args, w) => w.state },
      {
        name: 'add', kind: 'mutation', description: 'Add by to the count.', args: z.object({ id: z.string(), by: z.number().default(1), items: z.array(z.object({ name: z.string() })).optional() }),
        handler: ({ by }, w) => w.update((state) => ({ count: state.count + by })),
      },
      { name: 'loose', kind: 'mutation', description: 'Take any field.', args: z.looseObject({ id: z.string() }), handler: (args) => Object.keys(args) },
      {
        name: 'refuse', kind: 'mutation', description: 'Refuse a color.', args: z.object({ color: z.string() }),
        handler: ({ color }): number => { throw new Error(color + ' is not a color; use red') },
      },
      { name: 'large', kind: 'mutation', description: 'Take a large schema.', args: z.object({ id: z.string().describe('x'.repeat(4_000)) }), handler: () => 1 },
      { name: 'report', kind: 'mutation', description: 'Only for the page: report the size.', args: z.object({ width: z.number() }), handler: () => 1 },
    ],
  })
}
`

const errorOf = (answer) => answer.isError ? answer.body?.error : undefined

/** agent_fixes.errors, with the count of the widget as the proof that no handler ran. */
async function errorCases({ call, check, count }) {
  const missing = errorOf(await call('widget_describe', { slug: 'no-such-slug' }))
  check('agent_fixes.errors: unknown-widget names the widgets that exist, without main',
    missing?.code === 'unknown-widget' && missing.message.includes(SLUG) && missing.message.includes('sample') && !/\bmain\b/.test(missing.message), JSON.stringify(missing))

  const action = errorOf(await call('widget_call', { slug: SLUG, action: 'ad', requestId: 'answers-1' }))
  check('agent_fixes.errors: unknown-action names the actions of the widget',
    action?.code === 'unknown-action' && ['get', 'add', 'loose', 'refuse', 'large', 'report'].every((name) => action.message.includes(name)), JSON.stringify(action))

  const bad = errorOf(await call('widget_call', { slug: SLUG, action: 'add', args: { by: 2 }, requestId: 'answers-2' }))
  check('agent_fixes.errors: invalid-args of an action gives the args schema',
    bad?.code === 'invalid-args' && bad.args?.properties?.id?.type === 'string' && JSON.stringify(bad.args.required) === '["id"]' && /args/.test(bad.nextStep), JSON.stringify(bad))
  const again = await call('widget_call', { slug: SLUG, action: 'add', args: { id: 'a', by: 2 }, requestId: 'answers-2' })
  const twice = await call('widget_call', { slug: SLUG, action: 'add', args: { id: 'a', by: 2 }, requestId: 'answers-2' })
  check('agent_fixes.errors: a refused call keeps its requestId free: the fixed call runs, and the same call again is a replay',
    !again.isError && again.body.replayed !== true && twice.body?.replayed === true && await count() === 2, JSON.stringify({ again: again.body, twice: twice.body }))
  const large = errorOf(await call('widget_call', { slug: SLUG, action: 'large', args: {} }))
  check('agent_fixes.errors: invalid-args leaves out a schema over 4,000 characters and names widget_describe',
    large?.code === 'invalid-args' && large.args === undefined && large.nextStep.includes('widget_describe'), JSON.stringify(large))
  const input = errorOf(await call('widget_call', { slug: SLUG, action: 5 }))
  check('agent_fixes.errors: invalid-args of a tool input does not name widget_describe',
    input?.code === 'invalid-args' && input.args === undefined && !input.nextStep.includes('widget_describe'), JSON.stringify(input))
  const thrown = errorOf(await call('widget_call', { slug: SLUG, action: 'refuse', args: { color: 'blurple' } }))
  check('agent_fixes.errors: handler-error gives the message and says to change what it names and call again',
    thrown?.code === 'handler-error' && thrown.message.includes('use red') && thrown.nextStep === HANDLER_STEP, JSON.stringify(thrown))
}

/** agent_fixes.ignored and agent_fixes.await. */
async function fieldCases({ call, check, count }) {
  const before = await count()
  const dropped = await call('widget_call', { slug: SLUG, action: 'add', args: { id: 'a', bye: 5, items: [{ name: 'a', naem: 'b' }, { name: 'c', naem: 'd' }] }, note: 1, requestId: 'answers-3' })
  check('agent_fixes.ignored: a call with unknown fields runs as before, and ignored names the fields of the input and of the args, also in an item of an array',
    !dropped.isError && JSON.stringify([...dropped.body.ignored ?? []].sort()) === '["bye","items[].naem","note"]' && await count() === before + 1, JSON.stringify(dropped.body))
  const tool = await call('widget_describe', { slug: SLUG, action: 'add' })
  const known = await call('widget_call', { slug: SLUG, action: 'add', args: { id: 'a' }, requestId: 'answers-4' })
  const loose = await call('widget_call', { slug: SLUG, action: 'loose', args: { id: 'a', bye: 5 }, requestId: 'answers-5' })
  check('agent_fixes.ignored: any tool names its dropped fields, and an answer with nothing dropped, also of a loose schema, has no ignored',
    JSON.stringify(tool.body?.ignored) === '["action"]' && !known.isError && !Object.hasOwn(known.body, 'ignored') && loose.body?.result?.includes('bye') && !Object.hasOwn(loose.body, 'ignored'),
    JSON.stringify({ tool: tool.body?.ignored, known: known.body, loose: loose.body }))

  const { cursor } = (await call('widget_changes')).body
  const from = Date.now()
  const never = errorOf(await call('widget_await', { since: cursor, slugs: [SLUG], kinds: ['call'], actions: ['get', 'ad'], timeoutMs: 5_000 }))
  const ms = Date.now() - from
  const free = [{ kinds: ['call'] }, { slugs: [SLUG], kinds: ['added', 'call'] }, { slugs: [SLUG] }]
  const waited = await Promise.all(free.map((filters) => call('widget_await', { since: cursor, actions: ['ad'], timeoutMs: 100, ...filters })))
  check('agent_fixes.await: a wait for an action that no widget of slugs has gives unknown-action at once with the mutations, and a wait with no slugs, or with a kind that has no action, waits',
    never?.code === 'unknown-action' && /add, loose, refuse, large, report/.test(never.message) && ms < 1_000 && waited.every((answer) => answer.body?.status === 'timeout'), JSON.stringify({ never, ms, waited: waited.map((answer) => answer.body) }))
}

/** agent_fixes.await: a reload renames the action add. The log still gives its call, and a wait for a later one is refused. */
async function renamedCase({ call, check, install }) {
  const { cursor } = (await call('widget_changes')).body
  await call('widget_call', { slug: SLUG, action: 'add', args: { id: 'a' }, requestId: 'answers-7' })
  const renamed = await install(SLUG, SOURCE.replace("name: 'add'", "name: 'plus'"))
  const filters = { slugs: [SLUG], kinds: ['call'], actions: ['add'], timeoutMs: 1_000 }
  const logged = await call('widget_await', { since: cursor, ...filters })
  const later = await call('widget_await', { since: logged.body?.cursor ?? cursor, ...filters })
  check('agent_fixes.await: with an older cursor, a wait for an action that a reload renamed gives its logged call, and a wait after it gives unknown-action',
    renamed?.application === 'applied' && logged.body?.status === 'changed' && logged.body.changes.length === 1 && logged.body.changes[0].action === 'add' && errorOf(later)?.code === 'unknown-action',
    JSON.stringify({ renamed: renamed?.error ?? renamed?.application, logged: logged.body, later: later.body }))
}

/** agent_fixes.listen, first_text, by, describe, and shown. */
async function textCases({ client, call, check, listed }) {
  const contract = (await call('widget_describe', { slug: SLUG })).body
  const actions = new Map(contract.actions.map((action) => [action.name, action]))
  check('agent_fixes.describe: a field with a default is not required, no schema has a $schema line, and an action only for the page has no args and no returns',
    JSON.stringify(actions.get('add').args.required) === '["id"]' && !JSON.stringify(contract).includes('$schema') && JSON.stringify(Object.keys(actions.get('report'))) === '["name","kind","description"]'
      && actions.get('add').returns !== undefined, JSON.stringify(contract))
  check('agent_fixes.listen: the hint of widget_describe has the condition before the rule, and names the part of the guide',
    contract.hint.includes('Listen only when the user must answer you through this widget. Then') && contract.hint.includes('Keep listening') && contract.stalePage === undefined, contract.hint)
  const text = client.getInstructions()
  check('agent_fixes.first_text: the server instructions name the three first calls together and one load of the tools, in at most 1036 characters',
    /berberine_modes, widget_guide with mode interact, and widget_list together/.test(text) && text.includes('in one request') && text.length <= 1036, String(text.length))
  const about = (name) => listed.find((tool) => tool.name === name)?.description ?? ''
  check('agent_fixes.by: widget_changes says what page and a subscription mean, and window_set says that minimised false brings a window to the front',
    about('widget_changes').includes('page is the window of the widget') && about('widget_changes').includes('subscription:<slug>') && about('window_set').includes('in front of the other windows'), about('widget_changes'))
  const drawn = (await call('widget_call', { slug: SLOT, action: 'draw', args: { name: 'Second', screen: 'root = Card([Knob("cutoff")])' }, requestId: 'answers-6' })).body
  check('agent_fixes.shown: a drawing that the user does not see gives shown false, why, and a next step',
    drawn?.result?.shown === false && drawn.result.why === 'no window' && /in the chat/.test(drawn.result.nextStep), JSON.stringify(drawn))
}

/** `client` is the MCP client, `body` reads an answer, `listed` is its tools/list, and `work` is a folder of the check. */
export async function answersPart({ client, body, check, listed, work }) {
  const call = async (name, args = {}) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const install = async (slug, source) => {
    const dir = join(work, slug)
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'index.ts'), source)
    return (await call('widget_install', { dir })).body
  }
  const installed = [await install(SLUG, SOURCE), await install(SLOT, slotGateSource(SLOT))]
  check('agent_fixes.answers: the two widgets of this part install', installed.every((answer) => answer?.application === 'applied'), JSON.stringify(installed.map((answer) => answer?.error ?? answer?.application)))
  const count = async () => (await call('widget_changes', { slug: SLUG })).body?.state?.count
  await errorCases({ call, check, count })
  await fieldCases({ call, check, count })
  await textCases({ client, call, check, listed })
  await renamedCase({ call, check, install })
  for (const slug of [SLUG, SLOT]) await call('widget_remove', { slug })
}
