/**
 * contract.existing for tools/widgets-main.mjs: the source folder of an installed widget is from before the contract. It
 * has no `about` and no `description`, and one action gives `unknown`. The Reload of the operator applies with warnings,
 * and the `widget_reload` of an agent is refused.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { legacyTemplate } from './fixtures/legacy-widget-template.mjs'

const RAW = "{ name: 'raw', kind: 'query', description: 'Give raw data.', handler: (): unknown => 1 },"

/** `call` calls one MCP tool, and `route` one action over HTTP. `dir` is a new folder for the widget. */
export async function oldSourcePart({ call, route, check, dir }) {
  const slug = 'main-old'
  const fresh = legacyTemplate(slug, 'Old source').body.files[0].text
  const old = fresh.replace(/^ *about: .*\n/m, '').replace('    actions: [\n', `    actions: [\n      ${RAW}\n`).replaceAll(/ *description: '[^']*',/g, '')
  const write = (text) => { mkdirSync(join(dir, 'src'), { recursive: true }); writeFileSync(join(dir, 'src', 'index.ts'), text) }
  const describe = async () => (await call('widget_describe', { slug })).body
  const state = async () => (await call('widget_changes', { slug })).body?.state

  write(fresh)
  const installed = await call('widget_install', { dir })
  await route(slug, 'add', { by: 7 })
  write(old)
  const agent = await call('widget_reload', { slug })
  check('contract.existing: widget_reload of an agent refuses a source from before the contract, and the old version stays',
    !installed.isError && agent.isError && agent.body?.error?.code === 'gate-failed' && (await describe())?.gaps === undefined, JSON.stringify(agent.body))

  const reload = (await route('main', 'reload', { slug })).body?.result
  const contract = await describe()
  const returns = Object.fromEntries((contract?.actions ?? []).map((action) => [action.name, action.returns]))
  check('contract.existing: the Reload of the operator applies the same source, the state stays, gaps names each missing line, and only the refused action has no returns',
    reload?.ok === true && reload.application === 'applied' && (await state())?.count === 7
      && JSON.stringify(contract?.gaps) === JSON.stringify(['about', 'raw.description', 'get.description', 'add.description', 'reset.description'])
      && returns.raw === null && ['get', 'add', 'reset'].every((name) => returns[name] !== null), JSON.stringify({ reload, contract }))
  check('contract.existing: the answer of Reload warns about the missing lines and the refused type',
    reload?.warnings?.some((line) => line.includes('no about, raw.description')) && reload.warnings.some((line) => line.endsWith('action raw: result is unknown')), JSON.stringify(reload?.warnings))

  write(old.replace('handler: (): unknown => 1', "handler: (): number => 'text'"))
  const broken = (await route('main', 'reload', { slug })).body?.result
  check('contract.existing: Reload still refuses a type error', broken?.ok === false && broken.code === 'gate-failed' && broken.diagnostics?.some((line) => line.includes('TS2322')), JSON.stringify(broken))
  await call('widget_remove', { slug })
}
