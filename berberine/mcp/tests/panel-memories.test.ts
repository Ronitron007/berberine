import type { WidgetNote, WidgetStanding, WidgetStatus } from '@berberine/widgets'
import { describe, expect, it, vi } from 'vitest'
import { memoryActions, type MemoryActions } from '../../widget-main/src/memories.ts'
import { createMemories } from '../../widgets/src/memories.ts'
import { createNotes, NOTE_KINDS } from '../../widgets/src/notes.ts'

const STATUSES: Record<string, WidgetStatus> = {
  canvas: { kind: 'live' },
  off: { kind: 'turned-off' },
  safe: { kind: 'safe-mode', message: 'the host is in safe mode' },
  broken: { kind: 'failed', reason: 'timer throw' },
  held: { kind: 'failed', reason: 'its saved data cannot be read', dataHeld: true },
}
const standings = Object.entries(STATUSES).map(([slug, status]): WidgetStanding => ({ slug, status, rows: [], agent: true, turnedOff: false }))

function panel(stored: Record<string, WidgetNote[]> = {}, damaged: { reason?: string } = {}, warn: (message: string) => void = () => undefined): MemoryActions {
  const table = new Map(Object.entries(stored).map(([slug, notes]) => [slug, { notes }]))
  const store = createNotes(NOTE_KINDS.when, () => Promise.resolve({
    get: (slug) => table.get(slug),
    put: (slug, record) => { table.set(slug, record); return Promise.resolve() },
    delete: (slug) => Promise.resolve(table.delete(slug)),
  }), () => true, { reason: () => damaged.reason, release: () => Promise.resolve() })
  return memoryActions({
    records: createMemories(store, (slug) => ({ slug, title: slug, about: null })),
    rows: { standings: () => Promise.resolve(standings) },
    agentNames: () => Promise.resolve(new Map([['claude-code', 'Claude Code'], ['my-bot', 'My Bot']])),
    asHost: (run) => run(),
    refuse: (code) => { throw new Error(code) },
    warn,
  })
}

const memory = (id: string, by: string): WidgetNote => ({ id, text: `text ${id}`, by, at: 1 })

describe('agent_memory.panel: the actions of main', () => {
  it('gives a marker and the limits for a list that can not be read, logs the reason once, and an add starts a new list', async () => {
    const warn = vi.fn()
    const { list, change } = panel({}, { reason: 'line 1 is cut' }, warn)
    expect(await list('canvas')).toEqual({ unreadable: true, max: 5, textMax: 200 })
    await list('canvas')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('line 1 is cut'))
    await expect(change('canvas', { op: 'remove', id: 'a' })).rejects.toThrow('memories-unreadable')
    expect((await change('canvas', { op: 'add', text: 'Use it for plans.' })).memories).toMatchObject({ items: [{ text: 'Use it for plans.', by: 'you' }] })
  })

  it('adds, changes, and deletes a personal memory, with the author you', async () => {
    const { change, list } = panel()
    const added = await change('canvas', { op: 'add', text: 'Use it for plans.' })
    expect(added).toEqual({ slug: 'canvas', memories: { items: [{ id: expect.any(String), text: 'Use it for plans.', by: 'you', at: expect.any(Number) }], max: 5, textMax: 200 } })
    const { id } = added.memories.items[0]!
    expect((await change('canvas', { op: 'edit', id, text: 'Use it for maps.' })).memories.items).toMatchObject([{ id, text: 'Use it for maps.', by: 'you' }])
    expect((await change('canvas', { op: 'remove', id })).memories.items).toEqual([])
    expect((await list('canvas')).items).toEqual([])
  })

  it('makes the user the author of a memory of an agent that the user changes', async () => {
    const { change } = panel({ canvas: [memory('a', 'claude-code-0a1b2c'), memory('b', 'claude-code-0a1b2c')] })
    expect((await change('canvas', { op: 'edit', id: 'a', text: 'Mine.' })).memories.items.map(({ by }) => by)).toEqual(['you', 'Claude Code'])
  })

  it('gives each author a plain name: a chat app, an agent that the user named, and an agent with no row', async () => {
    const authors = ['claude-code-0a1b2c', 'my-bot-ffffff', 'some-other-agent-012345', 'you']
    expect((await panel({ canvas: authors.map((by, at) => memory(String(at), by)) }).list('canvas')).items.map(({ by }) => by)).toEqual(['Claude Code', 'My Bot', 'Some other agent', 'you'])
  })

  it('refuses with the codes of widget_memory', async () => {
    const full = panel({ canvas: ['a', 'b', 'c', 'd', 'e'].map((id) => memory(id, 'you')) })
    await expect(full.change('canvas', { op: 'add', text: 'six' })).rejects.toThrow('memories-full')
    await expect(full.change('canvas', { op: 'edit', id: 'a', text: 'x'.repeat(201) })).rejects.toThrow('bad-request')
    await expect(full.change('canvas', { op: 'edit', id: 'a', text: '' })).rejects.toThrow('bad-request')
    await expect(full.change('canvas', { op: 'remove', id: 'ghost' })).rejects.toThrow('unknown-memory')
    await expect(full.change('main', { op: 'add', text: 'x' })).rejects.toThrow('unknown-widget')
  })

  it.each([['off', 'widget-off'], ['safe', 'safe-mode'], ['broken', 'widget-failed'], ['held', 'data-held']])('shows the memories of the widget %s, and refuses a change with %s', async (slug, code) => {
    const { change, list } = panel({ [slug]: [memory('a', 'you')] })
    expect((await list(slug)).items).toHaveLength(1)
    await expect(change(slug, { op: 'remove', id: 'a' })).rejects.toThrow(code)
    expect((await list(slug)).items).toHaveLength(1)
  })
})
