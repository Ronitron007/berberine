/**
 * Not a check: the checks of a widget definition that tools/widgets-runtime.mjs and tools/widgets-mcp.mjs share out.
 * Each function gets the `check(name, ok, detail)` of its script.
 */

/** The registration of a definition in the runtime (unit contract.text): a second live register, and the contract gaps. */
export async function definitionChecks(host, check) {
  const conflict = await host.inspector.run(`try { wc.ctx.widgets.register(wc.def); return null } catch (error) { return { code: error.code, status: error.status } }`)
  check('conflict 409 on a second live register', conflict?.code === 'conflict' && conflict.status === 409, JSON.stringify(conflict))

  // contract.existing: the definition check has no about and no description, as an old bundle. It runs, and describe()
  // names each gap. One with only a blank about has only that gap, and sample has none.
  const gaps = await host.inspector.run(`
    const old = wc.ctx.widgets.describe('check')
    const fiber = wc.loader.ctx.plugin({ name: 'widgets-check-gap', inject: ['widgets'], apply(ctx) { ctx.widgets.register({ slug: 'gap', title: 'Gap', about: ' ', program: 'root = Card([])', initialState: { n: 0 }, actions: [{ name: 'get', kind: 'query', description: 'Give the state.', handler: (_args, w) => w.state }] }) } })
    await fiber
    const blank = wc.ctx.widgets.describe('gap')
    const got = await wc.ctx.widgets.call('gap', 'get', {}, { caller: 'check' })
    await fiber.dispose()
    return { old: { about: old.about, gaps: old.gaps, descriptions: old.actions.map((a) => a.description), names: old.actions.map((a) => a.name) }, blank: { about: blank.about, gaps: blank.gaps, get: blank.actions[0].description }, got: got.result, sample: Object.hasOwn(wc.ctx.widgets.describe('sample'), 'gaps') }`)
  check('a definition with no about and no description runs, and describe() gives null and names each gap (contract.existing)',
    gaps.old.about === null && gaps.old.descriptions.every((line) => line === null) && JSON.stringify(gaps.old.gaps) === JSON.stringify(['about', ...gaps.old.names.map((name) => `${name}.description`)]), JSON.stringify(gaps.old))
  check('a definition with a blank about and each description runs, and describe() names only about; sample has no gaps',
    gaps.blank.about === null && JSON.stringify(gaps.blank.gaps) === '["about"]' && gaps.blank.get === 'Give the state.' && gaps.got?.n === 0 && gaps.sample === false, JSON.stringify(gaps))
}

/** The answer of widget_describe for `sample` (spec contract): the whole contract in one answer, and no state. */
export function describeChecks(described, check) {
  const isLine = (text) => typeof text === 'string' && text.trim() !== '' && text.length <= 300
  check('widget_describe sample gives about and the description of each action, and no gaps (contract.text)',
    isLine(described?.about) && described.actions.length > 0 && described.actions.every((action) => isLine(action.description)) && !Object.hasOwn(described, 'gaps'),
    JSON.stringify({ about: described?.about, gaps: described?.gaps, actions: described?.actions?.map(({ name, description }) => ({ name, description })) }))
  const count = { type: 'object', properties: { count: { type: 'number' } }, required: ['count'] }
  const [get, add] = ['get', 'add'].map((name) => described?.actions?.find((action) => action.name === name))
  check('one widget_describe of sample gives about, and the description, kind, args, and returns of each action, and notes (spec contract)',
    isLine(described?.about) && isLine(get?.description) && isLine(add?.description) && get.kind === 'query' && add.kind === 'mutation' && get.args === null && add.args?.type === 'object' && add.args.properties?.by?.type === 'number'
      && [get, add].every((action) => JSON.stringify(action.returns) === JSON.stringify(count)) && Array.isArray(described.notes), JSON.stringify(described))
  check('widget_describe gives the contract and no state: no rev and no state (contract.describe)', described !== null && !Object.hasOwn(described, 'state') && !Object.hasOwn(described, 'rev'), JSON.stringify(Object.keys(described ?? {})))
}
