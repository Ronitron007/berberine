import type { Context, Fiber } from '@deepseek-ai/cordis'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WidgetRecordsService } from '../src/index.ts'
import { ctx, routes } from './runtime-fixture.ts'

let records: WidgetRecordsService
beforeEach(async () => {
  await ctx.plugin({ name: 'reader', inject: ['widgetRecords'], apply(owner: Context) { records = owner.widgetRecords } }).await()
})

async function register(slug: string): Promise<Fiber> {
  const fiber = ctx.plugin({ name: slug, inject: ['widgets'], apply(owner: Context) { owner.widgets.register({ initialState: null, slug, title: slug, program: 'root = Card([])', actions: [] }) } })
  await fiber.await()
  return fiber
}

const add = (text: string) => records.changeMemories('canvas', { op: 'add', text }, 'claude-1')

describe('agent_memory.panel: what the panel reads', () => {
  it('gives the personal memories and their limits, also after the widget went off', async () => {
    const fiber = await register('canvas')
    const { memory } = await add('Use it for plans.')
    const list = await records.memoryList('canvas')
    expect(list).toEqual({ items: [memory], max: 5, textMax: 200 })
    await fiber.dispose()
    await expect(records.memories('canvas')).rejects.toMatchObject({ code: 'unknown-widget' })
    expect(await records.memoryList('canvas')).toEqual(list)
  })

  it('tells the open panel of each change, also of the delete of the last one', async () => {
    await register('main')
    await register('canvas')
    const path = '/api/widgets/main/stream'
    const stream = await routes.get(path)!.fetch(new Request(`http://host${path}`))
    let text = ''
    const read = stream.body!.pipeThrough(new TextDecoderStream()).pipeTo(new WritableStream({ write(chunk) { text += chunk } }))
    const frames = (): number => text.split('"type":"data"').length - 1
    await vi.waitFor(() => { expect(text).toContain('"hello"') })
    await new Promise((resolve) => { setTimeout(resolve, 400) })
    const start = frames()
    const { memory } = await add('Use it for plans.')
    await vi.waitFor(() => { expect(frames()).toBe(start + 1) })
    await records.changeMemories('canvas', { op: 'remove', id: memory.id }, 'claude-1')
    await vi.waitFor(() => { expect(frames()).toBe(start + 2) })
    await ctx.fiber.dispose()
    await read
  })
})
