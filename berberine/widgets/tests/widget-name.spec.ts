import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { WidgetRecordsService, WindowRecord } from '../src/index.ts'
import { nameRecord, parseName, resetNameRecord, widgetTitles } from '../src/widget-name.ts'
import { ctx } from './runtime-fixture.ts'

const refuse = (message: string): never => { throw new Error(message) }
const record: WindowRecord = { updatedAt: 1, layer: 'top', color: '#ffffff', chosen: ['color'] }

describe('the name that the operator picks for a widget', () => {
  it('trims a name, and takes 60 characters, marks, and emoji', () => {
    for (const name of ['x'.repeat(60), '7', '🛒', 'किराना', '?']) expect(parseName(`  ${name}\n`, refuse)).toBe(name)
  })

  it('refuses a name with nothing to see, with two lines, or over 60 characters', () => {
    for (const name of ['', '   ', '\u200b', '\u0301']) expect(() => parseName(name, refuse)).toThrow('at least one character')
    for (const name of ['a\nb', 'a\u2028b', 'a\tb']) expect(() => parseName(name, refuse)).toThrow('one line')
    expect(() => parseName('x'.repeat(61), refuse)).toThrow('This name has 61 characters. Use 60 at most.')
    expect(() => parseName(7, refuse)).toThrow('A name is a text.')
  })

  it('counts the characters that the user sees, and still has a limit for the stored text', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}'
    for (const name of [family.repeat(6), family.repeat(60), 'क्षि'.repeat(60)]) expect(parseName(name, refuse)).toBe(name)
    expect(() => parseName(family.repeat(61), refuse)).toThrow('This name has 61 characters. Use 60 at most.')
    expect(() => parseName(`a${'\u0301'.repeat(2000)}`, refuse)).toThrow('This name is too long. Use a shorter one.')
  })

  it('wins over the title of the code, which stays as codeTitle only when it differs', () => {
    expect(widgetTitles(undefined, 'Code')).toEqual({ title: 'Code' })
    expect(widgetTitles(record, 'Code')).toEqual({ title: 'Code' })
    expect(widgetTitles(nameRecord(record, 'Mine'), 'Code')).toEqual({ title: 'Mine', codeTitle: 'Code' })
    expect(widgetTitles(nameRecord(record, 'Code'), 'Code')).toEqual({ title: 'Code' })
  })

  it('keeps the other window data, and a reset with no name writes nothing', () => {
    const named = nameRecord(record, 'Mine')
    expect(named).toMatchObject({ layer: 'top', color: '#ffffff', chosen: ['color'], name: 'Mine' })
    expect(resetNameRecord(named)).toEqual({ ...record, updatedAt: expect.any(Number) })
    expect(resetNameRecord(record)).toBeUndefined()
    expect(resetNameRecord(undefined)).toBeUndefined()
  })
})

describe('a name for a widget that is not live', () => {
  async function removedWidget(): Promise<WidgetRecordsService> {
    let records: WidgetRecordsService | undefined
    const row = ctx.plugin({
      name: 'sample',
      inject: ['widgets', 'widgetRecords'],
      apply(owner: Context) {
        records = owner.widgetRecords
        owner.widgets.register({ initialState: null, slug: 'sample', title: 'Sample', program: 'root = Card([])', actions: [] })
      },
    })
    await row.await()
    if (records === undefined) throw new Error('the fixture has no widgetRecords')
    const service = ctx.get('widgetRecords')!
    await service.setWindow('sample', { locked: false })
    await row.dispose()
    return service
  }

  it.each([
    ['name', (records: WidgetRecordsService) => records.setName('sample', 'Mine')],
    ['look', (records: WidgetRecordsService) => records.setLook('sample', { color: '#112233' })],
  ])('is refused right behind a Remove, so a new %s does not write the window record again', async (_kind, change) => {
    const records = await removedWidget()
    const removed = records.forgetWindow('sample')
    const late = change(records)
    await removed
    await expect(late).rejects.toMatchObject({ code: 'unknown-widget' })
    expect(records.titles('sample')).toEqual({ title: 'sample' })
  })
})
