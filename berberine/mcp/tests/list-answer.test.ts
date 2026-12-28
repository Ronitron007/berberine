import type { WidgetStanding, WidgetStatus } from '@berberine/widgets'
import { describe, expect, it } from 'vitest'
import { listRow, onFirst } from '../src/list-answer.ts'
import type { ListDeps } from '../src/list-answer.ts'

const widgets: Record<string, ReturnType<ListDeps['describe']> & { state: unknown, minimised?: true }> = {
  brand: { about: 'Keep the brand colours.', actions: [{ name: 'get' }, { name: 'palette', shared: true }], state: { hue: 3 } },
  poster: { about: null, actions: [{ name: 'get' }, { name: 'paint' }], subscriptions: [{ source: 'brand', query: 'palette', mutation: 'paint' }], state: {} },
  review: { actions: [{ name: 'get' }, { name: 'draw' }], state: { slots: { main: {} } } },
  plain: { actions: [{ name: 'get' }], state: { count: 1 } },
  docked: { actions: [{ name: 'get' }], state: {}, minimised: true },
}

const deps: ListDeps = {
  describe: (slug) => {
    const widget = widgets[slug]
    if (widget === undefined) throw new Error(`unknown widget ${slug}`)
    return widget
  },
  state: (slug) => widgets[slug]?.state,
  minimised: (slug) => widgets[slug]?.minimised === true,
  titles: (slug, codeTitle) => slug === 'renamed' ? { title: 'Mine', codeTitle } : { title: codeTitle },
}

const summary = (slug: string) => ({ slug, title: `Title of ${slug}`, rev: 1, programRev: 1 })
const standing = (slug: string, status: WidgetStatus, extra: Partial<WidgetStanding> = {}): WidgetStanding => ({ slug, status, rows: [], agent: true, turnedOff: false, ...extra })
const live = (slug: string): WidgetStanding => standing(slug, { kind: 'live' }, { summary: summary(slug) })
const on = (slug: string) => ({ ...summary(slug), status: 'on' })

describe('agent_answers.discover: widget_list shows what an agent can miss', () => {
  it('gives the about line and names the shared queries of a source', () => {
    expect(listRow(live('brand'), undefined, deps)).toEqual({ ...on('brand'), about: 'Keep the brand colours.', shared: ['palette'] })
  })

  it('names the links of a subscriber, without the local mutation', () => {
    expect(listRow(live('poster'), undefined, deps)).toEqual({ ...on('poster'), links: [{ source: 'brand', query: 'palette' }] })
  })

  it('marks a widget with a Slot', () => {
    expect(listRow(live('review'), undefined, deps)).toEqual({ ...on('review'), slot: true })
  })

  it('adds only the status to a widget with no line, no Slot, no shared query, and no link, or that fails to describe', () => {
    expect(listRow(live('plain'), undefined, deps)).toEqual(on('plain'))
    expect(listRow(live('gone'), undefined, deps)).toEqual(on('gone'))
  })
})

describe('widget_reach.list: the status of each widget', () => {
  it('marks a widget whose window is in the dock', () => {
    expect(listRow(live('docked'), undefined, deps)).toEqual({ ...on('docked'), minimised: true })
  })

  it('gives a widget that is off with its stored title and about, and with no rev', () => {
    const off = standing('timer', { kind: 'turned-off' }, { turnedOff: true })
    expect(listRow(off, { title: 'Timer', about: 'Count down.' }, deps)).toEqual({ slug: 'timer', title: 'Timer', status: 'off', about: 'Count down.' })
  })

  it('gives the slug as the title of a widget from before the installer stored it', () => {
    expect(listRow(standing('timer', { kind: 'turned-off' }), {}, deps)).toEqual({ slug: 'timer', title: 'timer', status: 'off' })
  })

  it('gives the reason of a failed widget, also when its row did not register', () => {
    const failed = { kind: 'failed', reason: 'it threw' } as const
    expect(listRow(standing('bad', failed, { summary: { ...summary('bad'), failed: 'it threw' } }), undefined, deps)).toEqual({ ...summary('bad'), status: 'failed', failed: 'it threw' })
    expect(listRow(standing('bad', failed), { title: 'Bad' }, deps)).toEqual({ slug: 'bad', title: 'Bad', status: 'failed', failed: 'it threw' })
  })

  it('gives the name that the user picked as the title, and the title of the code as codeTitle, for a widget that is on, off, or failed', () => {
    const names = { title: 'Mine', codeTitle: 'Timer' }
    const named = { ...summary('renamed'), ...names }
    expect(listRow(standing('renamed', { kind: 'live' }, { summary: named }), undefined, deps)).toEqual({ ...named, status: 'on' })
    expect(listRow(standing('renamed', { kind: 'turned-off' }), { title: 'Timer' }, deps)).toEqual({ slug: 'renamed', ...names, status: 'off' })
    expect(listRow(standing('renamed', { kind: 'failed', reason: 'x' }, { summary: named }), undefined, deps)).toMatchObject(names)
  })

  it('keeps the message of safe mode', () => {
    const off = { reason: 'safe-mode', message: 'safe mode: off' } as const
    expect(listRow(standing('timer', { kind: 'safe-mode', message: off.message }, { summary: { ...summary('timer'), off } }), undefined, deps)).toEqual({ ...summary('timer'), status: 'safe-mode', off })
  })

  it('puts the widgets that are on first and keeps the order of the rest', () => {
    const rows = [standing('a', { kind: 'turned-off' }), live('b'), standing('c', { kind: 'failed', reason: 'x' }), live('d')].map((one) => listRow(one, undefined, deps))
    expect(onFirst(rows).map((row) => row.slug)).toEqual(['b', 'd', 'a', 'c'])
  })
})
