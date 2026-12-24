import type { Context } from '@deepseek-ai/cordis'
import { expect, it } from 'vitest'
import type { WidgetRecordsService, WindowData } from '../src/index.ts'
import { ctx, routes } from './runtime-fixture.ts'

const SLUG = 'fresh'

async function records(): Promise<WidgetRecordsService> {
  let found: WidgetRecordsService | undefined
  await ctx.plugin({ name: 'reader', inject: ['widgetRecords'], apply(owner: Context) { found = owner.widgetRecords } }).await()
  if (found === undefined) throw new Error('the fixture has no widgetRecords')
  return found
}

async function register(): Promise<void> {
  await ctx.plugin({
    name: SLUG,
    inject: ['widgets'],
    apply(owner: Context) {
      owner.widgets.register({ initialState: null, slug: SLUG, title: SLUG, program: 'root = Card([])', actions: [], window: { layer: 'normal', width: 396, height: 490, resizable: true } })
    },
  }).await()
}

async function shownWindow(): Promise<WindowData | undefined> {
  const stream = await routes.get('/api/widgets/events')!.fetch(new Request('http://host/api/widgets/events'))
  const text = stream.text()
  await ctx.fiber.dispose()
  const [, hello] = /^data: (.*)$/m.exec(await text) ?? []
  return (JSON.parse(hello ?? '{}') as { windows?: Record<string, WindowData> }).windows?.[SLUG]
}

const DEFAULTS = { layer: 'normal', width: 396, height: 490, resizable: true }

it('a widget that starts minimised is in the dock at its first start, with its own window defaults and no choice of the operator', async () => {
  await (await records()).startMinimised(SLUG)
  await register()
  expect(await shownWindow()).toMatchObject({ ...DEFAULTS, minimised: true, chosen: [] })
})

it('a widget with no such record shows at its first start', async () => {
  await register()
  expect(await shownWindow()).toMatchObject({ ...DEFAULTS, minimised: false })
})

it('a slug that has a window record keeps it', async () => {
  const service = await records()
  await register()
  await service.setWindow(SLUG, { layer: 'top' })
  await service.startMinimised(SLUG)
  expect(await shownWindow()).toMatchObject({ layer: 'top', minimised: false })
})
