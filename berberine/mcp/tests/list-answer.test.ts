import { describe, expect, it } from 'vitest'
import { listRow } from '../src/list-answer.ts'
import type { ListDeps } from '../src/list-answer.ts'

const widgets: Record<string, { actions: { name: string, shared?: true }[], subscriptions?: { source: string, query: string, mutation: string }[], state: unknown }> = {
  brand: { actions: [{ name: 'get' }, { name: 'palette', shared: true }], state: { hue: 3 } },
  poster: { actions: [{ name: 'get' }, { name: 'paint' }], subscriptions: [{ source: 'brand', query: 'palette', mutation: 'paint' }], state: {} },
  review: { actions: [{ name: 'get' }, { name: 'draw' }], state: { slots: { main: {} } } },
  plain: { actions: [{ name: 'get' }], state: { count: 1 } },
}

const deps: ListDeps = {
  describe: (slug) => {
    const widget = widgets[slug]
    if (widget === undefined) throw new Error(`unknown widget ${slug}`)
    return widget
  },
  state: (slug) => widgets[slug]?.state,
}

const row = (slug: string) => ({ slug, title: slug, rev: 1, programRev: 1 })

describe('agent_answers.discover: widget_list shows what an agent can miss', () => {
  it('names the shared queries of a source', () => {
    expect(listRow(row('brand'), deps)).toEqual({ ...row('brand'), shared: ['palette'] })
  })

  it('names the links of a subscriber, without the local mutation', () => {
    expect(listRow(row('poster'), deps)).toEqual({ ...row('poster'), links: [{ source: 'brand', query: 'palette' }] })
  })

  it('marks a widget with a Slot', () => {
    expect(listRow(row('review'), deps)).toEqual({ ...row('review'), slot: true })
  })

  it('adds nothing to a widget with no Slot, no shared query, and no link', () => {
    expect(listRow(row('plain'), deps)).toEqual(row('plain'))
  })

  it('keeps the row of a widget that is off, or that fails to describe', () => {
    const off = { ...row('brand'), off: { reason: 'safe-mode', message: 'off' } }
    expect(listRow(off, deps)).toBe(off)
    expect(listRow(row('gone'), deps)).toEqual(row('gone'))
  })
})
