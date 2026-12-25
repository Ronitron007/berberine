import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import type { WidgetRowsService } from '../src/widget-rows.ts'
import { ctx } from './runtime-fixture.ts'

function keysOf(value: object): PropertyKey[] {
  const keys: PropertyKey[] = []
  for (let item: object | null = value; item !== null && item !== Object.prototype; item = Object.getPrototypeOf(item) as object | null) keys.push(...Reflect.ownKeys(item))
  return keys
}

describe('the service widgetRows', () => {
  it('has no property that gives its source, its host context, or its cache', async () => {
    let service: WidgetRowsService | undefined
    await ctx.plugin({ name: 'reader', inject: ['widgetRows'], apply(inner: Context) { service = inner.widgetRows } }).await()
    if (service === undefined) throw new Error('the reader did not get the service')
    const original = Reflect.get(service, Symbol.for('cordis.original')) as object
    for (const item of [service, original]) {
      expect(keysOf(item)).not.toEqual(expect.arrayContaining(['source']))
      expect(Reflect.get(item, 'source')).toBeUndefined()
      expect(Reflect.get(item, 'host')).toBeUndefined()
      expect(Reflect.get(item, 'cache')).toBeUndefined()
    }
    expect(await service.standings()).toEqual([])
  })

  it('a change with no plugin manager tells that, and not that the row is missing', async () => {
    await expect(ctx.widgetRows.setEnabled('alpha', false)).rejects.toMatchObject({ code: 'unavailable' })
    await expect(ctx.widgetRows.restart('alpha', () => Promise.reject(new Error('it prepared')))).rejects.toMatchObject({ code: 'unavailable' })
  })

  it('is readable only while the plugin manager and the Loader run', async () => {
    const reader = (): boolean => ctx.widgetRows.readable()
    expect(reader()).toBe(false)
    const manager = ctx.plugin({ name: 'manager', apply(inner: Context) { inner.provide('pluginManager', {} as never) } })
    await manager.await()
    expect(reader()).toBe(false)
    ctx.provide('loader', { entries: () => [] } as never)
    expect(reader()).toBe(true)
    await manager.dispose()
    expect(reader()).toBe(false)
  })
})
