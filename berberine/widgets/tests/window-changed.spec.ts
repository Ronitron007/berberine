import type { Context } from '@deepseek-ai/cordis'
import { beforeEach, describe, expect, it } from 'vitest'
import type { WidgetRecordsService, WindowChange, WindowChanged } from '../src/index.ts'
import { ctx, routes } from './runtime-fixture.ts'

const SLUG = 'sample'
const AGENT = { by: 'agent', agent: 'Check Agent', agentId: 'check-agent-1' } as const

let records: WidgetRecordsService
let seen: WindowChanged[]

beforeEach(async () => {
  seen = []
  ctx.on('widgets/window-changed', (change) => { seen.push(change) })
  await ctx.plugin({
    name: SLUG,
    inject: ['widgets', 'widgetRecords'],
    apply(owner: Context) {
      records = owner.widgetRecords
      owner.widgets.register({ initialState: null, slug: SLUG, title: SLUG, program: 'root = Card([])', window: { resizable: true }, actions: [] })
    },
  }).await()
})

async function post(change: WindowChange): Promise<number> {
  const path = `/api/widget-windows/${SLUG}`
  return (await routes.get(path)!.fetch(new Request(`http://host${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) }))).status
}

describe('widgets/window-changed', () => {
  it('names each part that is different after the change', async () => {
    const changes: WindowChange[] = [{ minimised: true }, { minimised: false, layer: 'normal' }, { x: 5, y: 6 }, { x: 1, y: 6, width: 400, height: 300 }, { locked: true }, { reset: true }]
    for (const change of changes) await records.setWindow(SLUG, change)
    expect(seen.map(({ did }) => did)).toEqual([['minimise'], ['open', 'layer'], ['move'], ['resize'], ['lock'], ['reset']])
  })

  it('has the agent of an agent, and no agent for the route of the user', async () => {
    await records.setWindow(SLUG, { minimised: true }, AGENT)
    expect(await post({ minimised: false })).toBe(200)
    expect(seen).toEqual([{ slug: SLUG, did: ['minimise'], ...AGENT }, { slug: SLUG, did: ['open'] }])
  })

  it('does not come when nothing is different, or when the change is refused', async () => {
    await records.setWindow(SLUG, { minimised: false }, AGENT)
    await records.setWindow(SLUG, { locked: true })
    seen = []
    await expect(records.setWindow(SLUG, { x: 1, y: 2 }, AGENT)).rejects.toMatchObject({ code: 'window-locked' })
    await records.setWindow(SLUG, { locked: true })
    expect(seen).toEqual([])
  })
})
