/**
 * The end of the runtime (`src/host-stop.ts`): a stop of the Host and a reload of the runtime row are no removal of a
 * widget, so a page stream ends with no `removed` frame. Turn off and Remove still send it.
 * Run: corepack pnpm exec vitest run --root berberine/widgets
 */
import type { Context, Fiber } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import type { WidgetDef } from '../src/index.ts'
import { ctx, routes, runtime } from './runtime-fixture.ts'

const definition = (slug: string): WidgetDef<null> => ({ initialState: null, slug, title: slug, program: 'root = Card([])', actions: [] })

async function widget(slug: string): Promise<Fiber> {
  const fiber = ctx.plugin({ name: slug, inject: ['widgets'], apply(owner: Context) { owner.widgets.register(definition(slug)) } })
  await fiber.await()
  return fiber
}

/** Open the page stream of `slug`. `text` gives all its text when the stream ends. */
async function page(slug: string): Promise<{ text: Promise<string> }> {
  const path = `/api/widgets/${slug}/stream`
  const answer = await routes.get(path)!.fetch(new Request(`http://host${path}`))
  return { text: answer.text() }
}

describe('the end of the runtime and the page streams', () => {
  it.each(['sample', 'main'])('ends the stream of %s with no removed frame at a stop of the Host', async (slug) => {
    await widget(slug)
    const open = await page(slug)
    await ctx.fiber.dispose()
    const text = await open.text
    expect(text).toContain('"hello"')
    expect(text).not.toContain('removed')
  })
  it.each(['sample', 'main'])('ends the stream of %s with no removed frame at a reload of the runtime, and takes a new stream', async (slug) => {
    await widget(slug)
    const open = await page(slug)
    await runtime.restart()
    expect(await open.text).not.toContain('removed')
    await vi.waitFor(() => { expect(routes.has(`/api/widgets/${slug}/stream`)).toBe(true) })
    const again = await page(slug)
    await ctx.fiber.dispose()
    expect(await again.text).toContain('"hello"')
  })
  it('sends the removed frame when only the widget ends, as at Turn off and Remove', async () => {
    const fiber = await widget('sample')
    const open = await page('sample')
    await fiber.dispose()
    expect(await open.text).toContain('"removed"')
  })
})
