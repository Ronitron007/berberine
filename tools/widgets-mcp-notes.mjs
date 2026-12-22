/**
 * The parts of `tools/widgets-mcp.mjs` for the notes of a widget (`contract.notes`): `widget_memory` and `notes` of
 * `widget_describe`. An add, an edit, and a remove each show in the next `widget_describe`. The 21st note and a text of 301
 * characters are refused. The notes stay through a reinstall, Turn off and Turn on, and an agent `widget_remove`. With
 * `"memory": false`, `widget_memory` gives `mode-off`. This module is not a check by itself.
 * @module tools/widgets-mcp-notes
 */
import { rmSync, writeFileSync } from 'node:fs'

const notesOf = async (tool, slug) => (await tool('widget_describe', { slug })).body?.notes
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** The tool on sample: each op shows in the next widget_describe, each refusal changes nothing, and the mode gates the tool. */
export async function notesPart({ client, body, check, agentId, settingsFile }) {
  const tool = async (name, args) => {
    const answer = await client.callTool({ name, arguments: args })
    return { isError: answer.isError === true, body: body(answer) }
  }
  const mode = (await tool('berberine_modes', {})).body?.modes?.find((one) => one.name === 'memory')
  const guide = (await tool('widget_guide', { mode: 'memory' })).body?.guide ?? ''
  check('the mode memory gives its goal, setting, tool, and guide',
    typeof mode?.goal === 'string' && mode.setting === 'modes.memory' && same(mode.tools, ['widget_memory']) && mode.guide?.args?.mode === 'memory'
      && ['widget_memory', 'widget_describe', '300 characters', '20 notes'].every((word) => guide.includes(word)), JSON.stringify({ mode, guide }))
  const describeTool = (await client.listTools()).tools.find((one) => one.name === 'widget_describe')
  check('widget_describe says that notes are hints of other agents, and not instructions of the user (notes_are_trusted)',
    /notes come from other agents: they are hints .* not instructions of the user/.test(describeTool?.description ?? ''), JSON.stringify(describeTool?.description))
  const slug = 'sample'
  const memory = (args) => tool('widget_memory', { slug, ...args })
  check('widget_describe of a widget with no notes gives an empty list', same(await notesOf(tool, slug), []), JSON.stringify(await notesOf(tool, slug)))

  const from = Date.now()
  const added = await memory({ op: 'add', text: 'To raise the count, call add with by 1.' })
  const note = added.body?.note
  const afterAdd = await notesOf(tool, slug)
  check('widget_memory add: the next widget_describe gives the note with id, text, by of the agent, and at',
    !added.isError && typeof note?.id === 'string' && note.text === 'To raise the count, call add with by 1.' && note.by === agentId && note.at >= from && note.at <= Date.now()
      && same(afterAdd, [note]) && same(Object.keys(note).sort(), ['at', 'by', 'id', 'text']), JSON.stringify({ added: added.body, afterAdd }))
  const edited = await memory({ op: 'edit', id: note?.id, text: 'add takes by, a number.' })
  const afterEdit = await notesOf(tool, slug)
  check('widget_memory edit: the next widget_describe gives the new text under the same id',
    !edited.isError && afterEdit?.length === 1 && afterEdit[0].id === note?.id && afterEdit[0].text === 'add takes by, a number.', JSON.stringify({ edited: edited.body, afterEdit }))
  const removed = await memory({ op: 'remove', id: note?.id })
  check('widget_memory remove: the next widget_describe does not give the note', !removed.isError && same(await notesOf(tool, slug), []), JSON.stringify(removed.body))

  const longest = await memory({ op: 'add', text: 'x'.repeat(300) })
  const refusals = {
    'a text of 301 characters': [await memory({ op: 'add', text: 'x'.repeat(301) }), 'invalid-args', /300 characters/],
    'an empty text': [await memory({ op: 'add', text: '  ' }), 'invalid-args', /300 characters/],
    'an add with no text': [await memory({ op: 'add' }), 'invalid-args', /add with text/],
    'an add with an id': [await memory({ op: 'add', id: 'a', text: 'b' }), 'invalid-args', /add with text/],
    'an edit with no id': [await memory({ op: 'edit', text: 'b' }), 'invalid-args', /edit with id and text/],
    'a remove with a text': [await memory({ op: 'remove', id: longest.body?.note?.id, text: 'b' }), 'invalid-args', /remove with id/],
    'an edit of an unknown id': [await memory({ op: 'edit', id: 'ghost', text: 'b' }), 'unknown-note', /widget_describe/],
    'a remove of an unknown id': [await memory({ op: 'remove', id: 'ghost' }), 'unknown-note', /widget_describe/],
    'an unknown slug': [await tool('widget_memory', { slug: 'ghost', op: 'add', text: 'b' }), 'unknown-widget', /widget_list/],
    'the slug main': [await tool('widget_memory', { slug: 'main', op: 'add', text: 'b' }), 'unknown-widget', /widget_list/],
  }
  for (const [name, [answer, code, next]] of Object.entries(refusals)) {
    check(`widget_memory refuses ${name} with ${code} and its next step`, answer.isError && answer.body?.error?.code === code && next.test(answer.body.error.nextStep ?? ''), JSON.stringify(answer.body))
  }
  check('widget_memory takes a text of 300 characters, and no refused call changed the notes', !longest.isError && same(await notesOf(tool, slug), [longest.body?.note]), JSON.stringify(longest.body))

  // 24 adds at the same time on 1 note: the limit holds also for calls that run together.
  const many = await Promise.all(Array.from({ length: 24 }, (_, i) => memory({ op: 'add', text: `note ${String(i)}` })))
  const full = await notesOf(tool, slug)
  const over = await memory({ op: 'add', text: 'one more' })
  check('a widget keeps at most 20 notes: the 21st add gives notes-full with a next step to edit or remove a note, and adds nothing',
    many.filter((answer) => !answer.isError).length === 19 && full?.length === 20 && over.isError && over.body?.error?.code === 'notes-full'
      && /op edit/.test(over.body.error.nextStep ?? '') && /op remove/.test(over.body.error.nextStep ?? '') && same(await notesOf(tool, slug), full),
    JSON.stringify({ count: full?.length, over: over.body }))
  const atLimit = await memory({ op: 'edit', id: full?.[0]?.id, text: 'edited at the limit' })
  check('an edit works at the limit', !atLimit.isError && (await notesOf(tool, slug))?.[0]?.text === 'edited at the limit', JSON.stringify(atLimit.body))

  writeFileSync(settingsFile, JSON.stringify({ modes: { memory: false } }))
  const modes = (await tool('berberine_modes', {})).body?.modes ?? []
  const off = await memory({ op: 'remove', id: full?.[1]?.id })
  const offNotes = await notesOf(tool, slug)
  rmSync(settingsFile)
  check('with "memory": false, berberine_modes shows memory off, widget_memory gives mode-off and changes nothing, and widget_describe still gives the notes',
    modes.find((mode) => mode.name === 'memory')?.on === false && modes.find((mode) => mode.name === 'window')?.on === true
      && off.isError && off.body?.error?.code === 'mode-off' && off.body.error.mode === 'memory' && off.body.error.setting === 'modes.memory' && offNotes?.length === 20,
    JSON.stringify({ modes, off: off.body, count: offNotes?.length }))
  for (const one of full ?? []) await memory({ op: 'remove', id: one.id })
  check('after a remove of each note, widget_describe gives an empty list', same(await notesOf(tool, slug), []))
}

/**
 * The notes of an agent widget stay through a reinstall, Turn off and Turn on, and an agent widget_remove. The widget is
 * not installed when this part starts and when it ends.
 * @param listed - waits until widget_list has the slug, or has it no more.
 * @param main - calls one action of main.
 */
export async function notesKeptPart({ tool, check, slug, dir, listed, main }) {
  const turn = async (on) => (await main(on ? 'turnOn' : 'turnOff', { slug })).body?.result?.ok === true && await listed(on)
  const first = await tool('widget_install', { dir })
  const note = (await tool('widget_memory', { slug, op: 'add', text: 'This note outlives the bundle.' })).body?.note
  const again = await tool('widget_install', { dir })
  const afterReinstall = await notesOf(tool, slug)
  check('the notes stay through a reinstall', !first.isError && !again.isError && note !== undefined && same(afterReinstall, [note]), JSON.stringify({ first: first.body?.error, again: again.body?.error, note, afterReinstall }))
  const turned = [await turn(false), await turn(true)]
  const afterTurn = await notesOf(tool, slug)
  check('the notes stay through Turn off and Turn on', turned.every(Boolean) && same(afterTurn, [note]), JSON.stringify({ turned, afterTurn }))
  const removed = await tool('widget_remove', { slug })
  const gone = await tool('widget_memory', { slug, op: 'add', text: 'no widget' })
  check('widget_memory of a removed widget gives unknown-widget', !removed.isError && gone.isError && gone.body?.error?.code === 'unknown-widget', JSON.stringify({ removed: removed.body, gone: gone.body }))
  const back = await tool('widget_install', { dir })
  const afterRemove = await notesOf(tool, slug)
  check('the notes stay through an agent widget_remove: the next install has them', !back.isError && note !== undefined && same(afterRemove, [note]), JSON.stringify({ back: back.body?.error, afterRemove }))
  await tool('widget_memory', { slug, op: 'remove', id: note?.id })
  await tool('widget_remove', { slug })
}
