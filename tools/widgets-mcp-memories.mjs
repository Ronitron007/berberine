import { rmSync, writeFileSync } from 'node:fs'
import { database } from './widgets-main-held.mjs'

const WISH = 'Use the sample, not text, when I count something.'
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const toolOf = (client, body) => async (name, args) => {
  const answer = await client.callTool({ name, arguments: args })
  return { isError: answer.isError === true, body: body(answer) }
}
const partOf = async (tool, slug) => (await tool('widget_describe', { slug, part: 'memories' })).body
const markOf = async (tool, slug) => (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === slug)?.mark
const codeOf = (answer) => answer.isError ? answer.body?.error?.code : 'ok'

async function limitCases({ check, memory, now }) {
  const before = await now()
  const refusals = {
    'a text of 201 characters': [await memory({ op: 'add', text: 'x'.repeat(201) }), 'invalid-args', /200 characters/],
    'an unknown kind': [await memory({ op: 'add', kind: 'why', text: 'x' }), 'invalid-args', /kind "when"/],
    'an edit of an unknown id': [await memory({ op: 'edit', id: 'ghost', text: 'x' }), 'unknown-memory', /memories\.items/],
  }
  for (const [name, [answer, code, next]] of Object.entries(refusals)) {
    check(`widget_memory with the kind when refuses ${name} with ${code} and its next step`, codeOf(answer) === code && next.test(answer.body.error.nextStep ?? ''), JSON.stringify(answer.body))
  }
  const adds = await Promise.all(Array.from({ length: 7 }, (_, i) => memory({ op: 'add', text: i === 0 ? 'x'.repeat(200) : `case ${String(i)}` })))
  const full = await now()
  const over = adds.filter((answer) => answer.isError)
  check('a widget keeps at most 5 personal memories: each add over the limit gives memories-full with a next step to edit or remove one',
    before.items.length === 0 && full.items.length === 5 && over.length === 2 && over.every((answer) => codeOf(answer) === 'memories-full' && /op edit/.test(answer.body.error.nextStep) && /op remove/.test(answer.body.error.nextStep)),
    JSON.stringify({ count: full.items.length, over: over.map((answer) => answer.body) }))
  for (const { id } of full.items) await memory({ op: 'remove', id })
  check('after a remove of each personal memory, the widget has the first mark again', same(await now(), before), JSON.stringify(await now()))
}

export async function memoriesPart({ client, body, check, agentId, settingsFile, connect }) {
  const slug = 'sample'
  const tool = toolOf(client, body)
  const memory = (args) => tool('widget_memory', { slug, kind: 'when', ...args })
  const now = async () => (await partOf(tool, slug))?.memories
  const start = await partOf(tool, slug)
  const contract = (await tool('widget_describe', { slug })).body
  check('widget_describe with part memories gives only slug, title, and memories, which the full answer has too',
    same(Object.keys(start ?? {}), ['slug', 'title', 'memories']) && same(contract?.memories, start.memories) && Array.isArray(contract.actions) && start.memories.save.includes(contract.about), JSON.stringify(start))
  check('widget_describe refuses another part with invalid-args', codeOf(await tool('widget_describe', { slug, part: 'state' })) === 'invalid-args')

  const added = await memory({ op: 'add', text: WISH })
  const { memory: item, memories } = added.body ?? {}
  check('widget_memory add with the kind when gives the memory and the new memories, which the next widget_describe gives too',
    !added.isError && item?.text === WISH && item.by === agentId && same(memories?.items, [item]) && memories.save.includes(`\n- ${WISH}\n`) && memories.save.endsWith(memories.mark) && same(await now(), memories), JSON.stringify(added.body))
  const kindless = await tool('widget_memory', { slug, op: 'edit', id: item?.id, text: 'x' })
  check('an edit of a personal memory with no kind gives unknown-note, and its next step names the kind when', codeOf(kindless) === 'unknown-note' && /memories\.items, send kind "when"/.test(kindless.body.error.nextStep), JSON.stringify(kindless.body))
  check('widget_memory with the kind when writes no note', same((await tool('widget_describe', { slug })).body?.notes, []))
  const other = await connect()
  try {
    const second = toolOf(other, body)
    check('the next widget_list of a second agent gives the new mark, and not the mark from before (agent_memory.sync)',
      await markOf(second, slug) === memories?.mark && memories.mark !== start.memories.mark, JSON.stringify({ before: start.memories.mark, after: await markOf(second, slug) }))
    const edited = await second('widget_memory', { slug, kind: 'when', op: 'edit', id: item?.id, text: 'Use the sample for tests.' })
    check('an edit of a second agent keeps the id and gives another mark', !edited.isError && same((await now()).items.map(({ id, text }) => [id, text]), [[item?.id, 'Use the sample for tests.']]) && edited.body.memories.mark !== memories?.mark, JSON.stringify(edited.body))
  } finally {
    await other.close()
  }

  writeFileSync(settingsFile, JSON.stringify({ modes: { memory: false } }))
  const refused = await memory({ op: 'remove', id: item?.id })
  const kept = await now()
  rmSync(settingsFile)
  check('with "memory": false, widget_memory with the kind when gives mode-off, and widget_describe still gives the memories', codeOf(refused) === 'mode-off' && kept?.items.length === 1, JSON.stringify({ refused: refused.body, kept }))
  await memory({ op: 'remove', id: item?.id })
  await limitCases({ check, memory, now })
}

export async function memoriesKeptPart({ tool, check, slug, dir, listed, main }) {
  const now = async () => (await partOf(tool, slug))?.memories
  const add = () => tool('widget_memory', { slug, kind: 'when', op: 'add', text: 'Use it for this check.' })
  const first = await tool('widget_install', { dir })
  check('widget_install gives the memories with the mark of widget_list', !first.isError && first.body?.memories?.mark === await markOf(tool, slug) && /memories\.save/.test(first.body.nextStep), JSON.stringify(first.body?.memories ?? first.body))
  const wanted = (await add()).body?.memories
  const again = await tool('widget_install', { dir })
  const reloaded = await tool('widget_reload', { slug })
  check('the personal memories stay through a reinstall and a reload, and both answers give them', wanted?.items.length === 1 && same(again.body?.memories, wanted) && same(reloaded.body?.memories, wanted), JSON.stringify({ wanted, again: again.body?.memories, reloaded: reloaded.body?.memories }))

  await main('turnOff', { slug })
  await listed(false)
  const off = [await tool('widget_describe', { slug, part: 'memories' }), await add()]
  const offInstall = await tool('widget_install', { dir })
  check('a widget that is off gives widget-off for its memories and for a write, no mark in widget_list, and no memories in the answer of an install',
    off.every((answer) => codeOf(answer) === 'widget-off') && await markOf(tool, slug) === undefined && offInstall.body?.turnedOff?.code === 'turned-off' && offInstall.body.memories === undefined, JSON.stringify({ off: off.map((answer) => answer.body), offInstall: offInstall.body?.turnedOff }))
  const on = await tool('widget_turn_on', { slug })
  check('the personal memories stay through Turn off and Turn on, and the row of widget_turn_on has the mark', on.body?.mark === wanted?.mark && same(await now(), wanted), JSON.stringify({ on: on.body, now: await now() }))

  const removed = await tool('widget_remove', { slug })
  const back = await tool('widget_install', { dir })
  check('the personal memories stay through an agent widget_remove', !removed.isError && same(back.body?.memories, wanted), JSON.stringify(back.body?.memories))
  const operator = await main('remove', { slug })
  const fresh = await tool('widget_install', { dir })
  check('the Remove of main deletes the personal memories', operator.body?.result?.ok === true && same(fresh.body?.memories, first.body?.memories), JSON.stringify({ operator: operator.body, fresh: fresh.body?.memories }))
  await tool('widget_remove', { slug })
}

const BAD = '{"notes":[{"id":"a1","text":"wanted by the user"}]}'

export async function memoriesDamagedPart({ connect, stop, start, body, check, home, dir, slug }) {
  let client = await connect()
  const tool = (name, args) => toolOf(client, body)(name, args)
  const restart = async (between) => {
    await client.close()
    await stop()
    between()
    await start()
    client = await connect()
    for (let i = 0; i < 100 && (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === slug)?.status !== 'on'; i += 1) await new Promise((resolve) => { setTimeout(resolve, 200) })
  }
  const add = (text) => tool('widget_memory', { slug, kind: 'when', op: 'add', text })
  await tool('widget_install', { dir })
  const before = (await add('wanted by the user')).body?.memories
  await restart(() => { database(home, (db) => db.prepare('UPDATE u_widgets_memories SET value = ? WHERE key = ?').run(BAD, slug)) })

  const row = (await tool('widget_list', {})).body?.widgets?.find((widget) => widget.slug === slug)
  const part = await tool('widget_describe', { slug, part: 'memories' })
  check('damaged memories: the row of widget_list has no mark, and the part memories gives memories-unreadable and says to keep the copy',
    before?.items.length === 1 && row?.status === 'on' && row.mark === undefined && codeOf(part) === 'memories-unreadable' && /Keep your own copy/.test(part.body.error.nextStep), JSON.stringify({ row, part: part.body }))
  const answers = { describe: await tool('widget_describe', { slug }), reload: await tool('widget_reload', { slug }), install: await tool('widget_install', { dir }) }
  check('damaged memories: widget_describe still gives the contract, and widget_install and widget_reload still work, each with memoriesSkipped and no memories',
    Object.values(answers).every((answer) => !answer.isError && answer.body.memories === undefined && /keep your copy/.test(answer.body.memoriesSkipped)) && Array.isArray(answers.describe.body.actions), JSON.stringify(Object.fromEntries(Object.entries(answers).map(([name, answer]) => [name, answer.body?.memoriesSkipped ?? answer.body]))))
  const edit = await tool('widget_memory', { slug, kind: 'when', op: 'edit', id: before?.items[0]?.id, text: 'x' })
  check('damaged memories: an edit gives memories-unreadable', codeOf(edit) === 'memories-unreadable', JSON.stringify(edit.body))

  const added = await add('wanted by the user')
  const wanted = added.body?.memories
  await restart(() => {})
  const record = database(home, (db) => db.prepare('SELECT value FROM u_widgets_aside').all().map((one) => JSON.parse(one.value)).find((one) => one.table === 'memories' && one.key === slug))
  check('damaged memories: an add starts a new list with a valid mark, says that the older memories are gone, also after a restart, and the damaged record stays',
    !added.isError && /Tell the user/.test(added.body.olderMemories) && wanted?.mark === before?.mark && await markOf(tool, slug) === wanted.mark && same((await partOf(tool, slug))?.memories, wanted) && record?.text === BAD, JSON.stringify({ added: added.body, record }))
  await tool('widget_remove', { slug })
  await client.close()
}
