import { database } from './widgets-main-held.mjs'

const WISH = 'Use this when I ask how a machine works.'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const panelOf = (route, slug) => ({
  shown: async () => (await route('main', 'widget', { slug })).body?.result?.memories,
  change: async (action, args) => (await route('main', action, { slug, ...args })).body?.result,
})

export async function memoriesPart({ call, route, waitRows, check, slug }) {
  const { shown, change } = panelOf(route, slug)
  const described = async () => (await call('widget_describe', { slug })).body
  const mark = async () => (await call('widget_list')).body?.widgets?.find((widget) => widget.slug === slug)?.mark
  const start = { mark: await mark(), notes: (await described())?.notes, shown: await shown() }
  check('agent_memory.panel: the query widget gives the personal memories and their limits', same(start.shown, { items: [], max: 5, textMax: 200 }) && /^[0-9a-f]{6}$/.test(start.mark ?? ''), JSON.stringify(start))

  const added = await change('addMemory', { text: ` ${WISH} ` })
  const item = added?.memories?.items?.[0]
  const first = { mark: await mark(), body: await described() }
  check('agent_memory.panel: a memory that the user adds in the panel gives another mark in widget_list, and the next widget_describe has it with the author you',
    added?.ok === true && item?.text === WISH && item.by === 'you' && first.mark !== start.mark && first.body?.memories?.mark === first.mark && first.body.memories.save.includes(`\n- ${WISH}\n`)
      && same(first.body.memories.items, [item]) && same(await shown(), added.memories), JSON.stringify({ added, start: start.mark, first: first.body?.memories }))
  check('agent_memory.panel: a memory of the panel is no note', same(first.body?.notes, start.notes), JSON.stringify(first.body?.notes))

  const edited = await change('editMemory', { id: item?.id, text: 'Use this when I ask how a bridge works.' })
  const second = await mark()
  check('agent_memory.panel: a change in the panel gives another mark', edited?.ok === true && edited.memories.items[0].id === item?.id && ![start.mark, first.mark].includes(second), JSON.stringify({ edited, second }))

  await call('widget_memory', { slug, kind: 'when', op: 'edit', id: item?.id, text: WISH })
  const byAgent = (await shown())?.items
  check('agent_memory.panel: the panel gives the agent that wrote last a plain name', byAgent?.[0]?.text === WISH && byAgent[0].by === 'Main check', JSON.stringify(byAgent))

  const refused = {
    long: await change('addMemory', { text: 'x'.repeat(201) }),
    ghost: await change('removeMemory', { id: 'ghost' }),
    main: (await route('main', 'addMemory', { slug: 'main', text: WISH })).body?.result,
    agent: (await call('widget_call', { slug: 'main', action: 'addMemory', args: { slug, text: WISH } })).body?.error,
  }
  check('agent_memory.panel: the actions refuse with the codes of widget_memory, and no agent can call them',
    refused.long?.code === 'bad-request' && refused.ghost?.code === 'unknown-memory' && refused.main?.code === 'unknown-widget' && refused.agent?.code === 'unknown-widget', JSON.stringify(refused))

  await route('main', 'turnOff', { slug })
  await waitRows((rows) => rows.get(slug)?.status?.kind === 'turned-off')
  const off = { shown: (await shown())?.items, change: await change('removeMemory', { id: item?.id }) }
  await route('main', 'turnOn', { slug })
  await waitRows((rows) => rows.get(slug)?.status?.kind === 'live')
  check('agent_memory.panel: the panel shows the memories of a widget that is off, and a change gives widget-off', same(off.shown, byAgent) && off.change?.code === 'widget-off', JSON.stringify(off))

  const removed = await change('removeMemory', { id: item?.id })
  check('agent_memory.panel: a delete in the panel gives the first mark again', removed?.ok === true && same(removed.memories, start.shown) && await mark() === start.mark, JSON.stringify({ removed, mark: await mark() }))
}

export async function keepForSafeMode({ route, check, slug }) {
  const kept = await panelOf(route, slug).change('addMemory', { text: WISH })
  check('agent_memory.panel: the second test widget keeps a memory for the start in safe mode', kept?.ok === true, JSON.stringify(kept))
}

export async function safeModeMemories({ route, check, slug }) {
  const { shown, change } = panelOf(route, slug)
  const memories = await shown()
  const refused = await change('addMemory', { text: WISH })
  check('agent_memory.panel: in safe mode the panel shows the memories of an agent widget, and a change gives safe-mode',
    memories?.items.length === 1 && memories.items[0].text === WISH && refused?.code === 'safe-mode', JSON.stringify({ memories, refused }))
}

const BAD = '{"notes":[{"id":"a1","text":"wanted by the user"}]}'

export async function damagedMemoriesPart({ stop, start, route, waitRows, check, home, slug }) {
  const { shown, change } = panelOf(route, slug)
  const live = () => waitRows((rows) => rows.get(slug)?.status?.kind === 'live')
  const before = await change('addMemory', { text: WISH })
  await stop()
  const spoiled = database(home, (db) => db.prepare('UPDATE u_widgets_memories SET value = ? WHERE key = ?').run(BAD, slug)).changes
  await start()
  await live()
  const read = (await route('main', 'widget', { slug })).body
  check('agent_memory.panel: with a damaged record, the query widget still gives the rest of the detail, and says that the memories can not be read',
    before?.ok === true && Number(spoiled) === 1 && read?.ok === true && Array.isArray(read.result?.actions) && same(read.result.memories, { unreadable: true, max: 5, textMax: 200 }), JSON.stringify({ spoiled: Number(spoiled), read: read?.result?.memories ?? read }))
  const refused = await change('removeMemory', { id: before?.memories?.items?.[0]?.id })
  check('agent_memory.panel: with a damaged record, a delete gives memories-unreadable', refused?.code === 'memories-unreadable', JSON.stringify(refused))
  const added = await change('addMemory', { text: WISH })
  await stop()
  await start()
  await live()
  const kept = await shown()
  const aside = database(home, (db) => db.prepare('SELECT value FROM u_widgets_aside').all().map((row) => JSON.parse(row.value)).find((record) => record.table === 'memories' && record.key === slug))
  check('agent_memory.panel: with a damaged record, an add in the panel starts a new list, also after a restart, and the damaged record stays',
    added?.ok === true && added.memories.items.length === 1 && added.memories.items[0].by === 'you' && same(kept, added.memories) && aside?.text === BAD, JSON.stringify({ added, kept, aside }))
}
