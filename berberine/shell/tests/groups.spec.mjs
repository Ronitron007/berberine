/**
 * The groups of the Widgets tab of main (spec main_widget, part main_widget.widgets.list, unit main.rows): the pure group
 * rule, the order of the groups, the closed group Off, and the filter. The default glyph of a look
 * (dock.look.default), and the icons that the look popover suggests with an empty search (dock.look.panel).
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { describe, expect, it } from 'vitest'
import { groupBatch, groupOf, groupWidgets, listItems, rowJob } from '../src/main-widget/groups.ts'
import { defaultGlyph } from '../src/main-widget/look-icon.tsx'
import { STARTER_ICONS, suggestIcons } from '../src/main-widget/look-pickers.tsx'

const row = (slug, kind, window, extra = {}) => ({ slug, title: slug, status: kind === 'failed' ? { kind, reason: 'it threw' } : { kind }, ...(window === undefined ? {} : { window }), ...extra })
const live = (slug) => row(slug, 'live', 'shown')
const docked = (slug) => row(slug, 'live', 'shown', { windowData: { minimised: true } })
const hidden = (slug) => row(slug, 'live', 'hidden')
const off = (slug) => row(slug, 'turned-off', undefined, { turnedOff: true })

describe('main_widget.widgets.list: the group of a widget', () => {
  it('puts a failed widget in Needs attention, a shown window On screen, a minimised window In dock, a hidden window in Hidden, and a widget that is off in Off', () => {
    expect(groupOf(row('a', 'failed', 'shown'))).toBe('attention')
    expect(groupOf(live('b'))).toBe('on-screen')
    expect(groupOf(row('b2', 'live', 'shown', { windowData: { minimised: false } }))).toBe('on-screen')
    expect(groupOf(docked('c'))).toBe('in-dock')
    expect(groupOf(hidden('d'))).toBe('hidden')
    expect(groupOf(row('d2', 'live', 'hidden', { windowData: { minimised: true } }))).toBe('hidden')
    expect(groupOf(off('e'))).toBe('off')
  })

  it('puts a widget that safe mode keeps off in Needs attention, and one that the operator also turned off in Off', () => {
    expect(groupOf(row('a', 'safe-mode'))).toBe('attention')
    expect(groupOf(row('b', 'safe-mode', undefined, { turnedOff: true }))).toBe('off')
  })

  it('orders the groups, keeps the order of the host in each group, and gives no empty group', () => {
    const groups = groupWidgets([off('o'), hidden('h1'), live('s'), hidden('h2'), row('f', 'failed', 'shown')])
    expect(groups.map((group) => [group.id, group.name, group.widgets.map((widget) => widget.slug)])).toEqual([
      ['attention', 'Needs attention', ['f']],
      ['on-screen', 'On screen', ['s']],
      ['hidden', 'Hidden', ['h1', 'h2']],
      ['off', 'Off', ['o']],
    ])
  })

  it('gives Hide all to On screen, Show all to In dock and Hidden, and the row job of each group', () => {
    expect(groupBatch('on-screen')).toEqual({ action: 'hide', keepMinimised: false })
    expect(groupBatch('in-dock')).toEqual({ action: 'show', keepMinimised: false })
    expect(groupBatch('hidden')).toEqual({ action: 'show', keepMinimised: true })
    expect(groupBatch('attention')).toBeUndefined()
    expect(groupBatch('off')).toBeUndefined()
    expect([row('a', 'failed', 'shown'), live('b'), docked('c'), hidden('d'), off('e')].map(rowJob)).toEqual(['details', 'front', 'show', 'show', undefined])
  })
})

describe('main_widget.widgets.list: the items of the list', () => {
  const widgets = [live('alpha'), docked('beta'), docked('gamma'), docked('delta'), off('omega')]
  it('gives each group its line and its rows with their place on the plate, and keeps Off closed', () => {
    const items = listItems(widgets, '', false)
    expect(items.map((item) => item.kind === 'head' ? `head:${item.group.id}:${String(item.closed)}` : `${item.widget.slug}:${item.place}:${String(item.visible)}`)).toEqual([
      'head:on-screen:false', 'alpha:only:true',
      'head:in-dock:false', 'beta:first:true', 'gamma:middle:true', 'delta:last:true',
      'head:off:true', 'omega:only:false',
    ])
    expect(listItems(widgets, '', true).find((item) => item.kind === 'row' && item.widget.slug === 'omega').visible).toBe(true)
  })

  it('keeps a row for each widget that the filter hides, last and not visible, and opens Off for a query', () => {
    const items = listItems(widgets, 'gam', false)
    expect(items.map((item) => item.kind === 'head' ? `head:${item.group.id}` : `${item.widget.slug}:${String(item.visible)}`)).toEqual([
      'head:in-dock', 'gamma:true', 'alpha:false', 'beta:false', 'delta:false', 'omega:false',
    ])
    expect(listItems(widgets, 'omega', false).filter((item) => item.kind === 'row' && item.visible).map((item) => item.widget.slug)).toEqual(['omega'])
  })
})

describe('dock.look.default: the default glyph', () => {
  it('gives the first letter or digit of each of the first two words, in capitals', () => {
    expect(defaultGlyph('Canvas 3D', 'canvas-3d')).toBe('C3')
    expect(defaultGlyph('Music', 'music')).toBe('M')
    expect(defaultGlyph('Message Board', 'board')).toBe('MB')
    expect(defaultGlyph('codex-chess', 'codex-chess')).toBe('CC')
    expect(defaultGlyph('smoke_queue now', 'q')).toBe('SQ')
    expect(defaultGlyph('— · —', 'notes')).toBe('N')
  })
})

describe('dock.look.panel: the icons of an empty search', () => {
  it('gives the icons that match the words of the title first, then the starter set', () => {
    const names = ['a-arrow-down', 'accessibility', 'bell', 'list-music', 'music', 'music-2', 'timer', 'home']
    expect(suggestIcons('Music', names)).toEqual(['list-music', 'music', 'music-2', 'bell', 'timer', 'home'])
    expect(suggestIcons('', names)).toEqual(['bell', 'timer', 'music', 'home'])
    expect(STARTER_ICONS).toHaveLength(40)
    expect(suggestIcons('Pomodoro').slice(0, 3)).toEqual(['bell', 'calendar', 'clock'])
  })
})
