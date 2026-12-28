import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

function listSource({ slug, state, start, query }) {
  return `import type { WidgetContext } from 'berberine:widget'

interface State ${state}

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Stored',
    about: 'A widget for a check of berberine.',
    program: 'root = Stack([])',
    initialState: ${start} as State,
    actions: [
      { name: 'list', kind: 'query', description: 'Give the entries.', handler: (_args, w): string[] => ${query} },
      { name: 'size', kind: 'query', description: 'Give a number.', handler: () => 1 },
    ],
  })
}
`
}

const OLD = { state: '{ todos: string[] }', start: "{ todos: ['milk'] }", query: 'w.state.todos' }
const RENAMED = { state: '{ items: string[] }', start: "{ items: ['milk'] }", query: 'w.state.items' }
const THROWS = { ...RENAMED, query: 'w.state.items.map((item) => item.trim())' }
const COMPATIBLE = { ...OLD, state: '{ todos: string[], note?: string }' }
const READS_BOTH = { state: '{ items?: string[], todos?: string[] }', start: "{ items: ['milk'] }", query: 'w.state.items ?? w.state.todos ?? []' }
const WRONG_AT_START = { ...OLD, query: "JSON.parse('{}') as string[]" }

export async function storedDataPart({ tool, check, dir }) {
  const slug = 'stored-check'
  const write = (version, name = slug) => {
    const folder = join(dir, name)
    mkdirSync(join(folder, 'src'), { recursive: true })
    writeFileSync(join(folder, 'src', 'index.ts'), listSource({ slug: name, ...version }))
    return folder
  }
  const install = async (version, name) => {
    const answer = await tool('widget_install', { dir: write(version, name) })
    return { ok: !answer.isError && answer.body?.application === 'applied', warnings: answer.body?.warnings ?? [], text: JSON.stringify(answer.body?.error ?? answer.body) }
  }
  const stored = async () => (await tool('widget_changes', { slug })).body
  const names = ({ warnings }, text) => warnings.length === 1 && warnings[0].startsWith('query list failed on the data stored before this install: ') && warnings[0].includes(text) && warnings[0].includes('Read the old shape too')

  const first = await install(WRONG_AT_START, 'stored-first')
  check('try_real_data: a first install does not run the queries on stored data', first.ok && first.warnings.length === 0, first.text)
  await tool('widget_remove', { slug: 'stored-first' })

  await install(OLD)
  const before = await stored()
  const same = await install(COMPATIBLE)
  check('try_real_data: a reinstall with a compatible change has no warning', same.ok && same.warnings.length === 0, same.text)

  const { cursor } = (await tool('widget_changes')).body
  const renamed = await install(RENAMED)
  const after = await stored()
  const { changes } = (await tool('widget_changes', { since: cursor, slug })).body
  check('try_real_data: a reinstall with a renamed field over stored data applies, with one warning that names the query, the wrong value, and the next step', renamed.ok && names(renamed, 'expected array'), renamed.text)
  check('try_real_data: the check changes no state, and no call shows in widget_changes', isDeepStrictEqual([after.rev, after.state], [before.rev, before.state]) && changes.every(({ kind }) => kind !== 'call' && kind !== 'state'), JSON.stringify({ before, after, changes }))

  const throws = await install(THROWS)
  check('try_real_data: a query that throws on the stored data gives one warning', throws.ok && names(throws, 'Cannot read properties of undefined'), throws.text)

  const both = await install(READS_BOTH)
  check('try_real_data: a new version that reads the old shape too has no warning', both.ok && both.warnings.length === 0, both.text)

  write(RENAMED)
  const reloaded = await tool('widget_reload', { slug })
  check('try_real_data: widget_reload gives the warning too', !reloaded.isError && names({ warnings: reloaded.body?.warnings ?? [] }, 'expected array'), JSON.stringify(reloaded.body))

  await tool('widget_turn_off', { slug })
  const off = await install(THROWS)
  check('try_real_data: a turned-off widget does not run its queries at the install', off.ok && off.warnings.length === 0 && off.text.includes('turned-off'), off.text)
  await tool('widget_turn_on', { slug })

  await tool('widget_remove', { slug })
  const again = await install(RENAMED)
  check('try_real_data: an install after widget_remove finds the kept data, and gives the warning', again.ok && names(again, 'expected array'), again.text)
  await tool('widget_remove', { slug })
}
