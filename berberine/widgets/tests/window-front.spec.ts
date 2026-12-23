/**
 * The `front` frame of the events route (`agent_fixes.app`): an agent that sets `minimised` false on a window that is on
 * screen brings it above the other windows. The same change by the operator, a page, or a script of the app does not.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import type { WidgetRecordsService, WindowChange } from '../src/index.ts'
import { ctx, routes } from './runtime-fixture.ts'

const SLUG = 'sample'

/** Make the changes with a live widget and an open events stream, and give the type of each frame after the `hello`. */
async function framesOf(change: (records: WidgetRecordsService) => Promise<unknown>): Promise<string[]> {
  let records: WidgetRecordsService | undefined
  await ctx.plugin({
    name: SLUG,
    inject: ['widgets', 'widgetRecords'],
    apply(owner: Context) {
      records = owner.widgetRecords
      owner.widgets.register({ initialState: null, slug: SLUG, title: SLUG, program: 'root = Card([])', actions: [] })
    },
  }).await()
  if (records === undefined) throw new Error('the fixture has no widgetRecords')
  // The defaults of the new widget make one write, so the first change here waits for it and its frame comes first.
  await records.setWindow(SLUG, { locked: false })
  const stream = await routes.get('/api/widgets/events')!.fetch(new Request('http://host/api/widgets/events'))
  await change(records)
  const text = stream.text()
  await ctx.fiber.dispose()
  const frames = [...(await text).matchAll(/^data: (.*)$/gm)].map(([, data]) => JSON.parse(data!) as { type: string, slug?: string })
  expect(frames[0]?.type).toBe('hello')
  return frames.slice(1).filter(({ type, slug }) => slug === SLUG && type !== 'removed').map(({ type }) => type)
}

const set = (change: WindowChange, by?: 'agent') => (records: WidgetRecordsService) => records.setWindow(SLUG, change, by === undefined ? {} : { by })

describe('an explicit minimised false', () => {
  it('of an agent on a window on screen gives a front frame after the window frame', async () => {
    expect(await framesOf(set({ minimised: false }, 'agent'))).toEqual(['window', 'front'])
  })

  it('of an agent on a window in the dock gives a front frame after the window frame that opens it, and a Minimise gives none', async () => {
    expect(await framesOf(async (records) => {
      await set({ minimised: true }, 'agent')(records)
      await set({ minimised: false }, 'agent')(records)
    })).toEqual(['window', 'window', 'front'])
  })

  it('of a script of the app, or through the route, gives no front frame', async () => {
    expect(await framesOf(async (records) => {
      await set({ minimised: false })(records)
      const path = `/api/widget-windows/${SLUG}`
      const answer = await routes.get(path)!.fetch(new Request(`http://host${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ minimised: false }) }))
      expect(answer.status).toBe(200)
    })).toEqual(['window', 'window'])
  })

  it('is needed: another change of an agent gives no front frame', async () => {
    expect(await framesOf(set({ layer: 'normal' }, 'agent'))).toEqual(['window'])
  })
})
