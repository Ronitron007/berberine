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

  it('a restart prepares nothing when a reload turns the row off while the restart waits for it', async () => {
    const row = { id: 'berberine-agent-alpha', options: { id: 'berberine-agent-alpha', name: 'berberine-widget-alpha' }, disabled: false, init: () => Promise.resolve() }
    const steps: string[] = []
    ctx.provide('pluginManager', {} as never)
    ctx.provide('loader', { entries: () => [row] } as never)
    ctx.provide('hmr', { runExclusive: (work: () => Promise<unknown>) => {
      steps.push('waited')
      row.disabled = true
      return work()
    } } as never)
    const restarted = ctx.widgetRows.restart('alpha', () => { steps.push('prepared'); return Promise.resolve() })
    await expect(restarted).rejects.toMatchObject({ code: 'no-row' })
    expect(steps).toEqual(['waited'])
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
