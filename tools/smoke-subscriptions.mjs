/** Install two bundles through MCP and read the receiving window after each source change. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function checkSubscriptions({ deadline, temp, mcpTool, findWidgetPage, pollWidget, note }) {
  const tool = await mcpTool(deadline)
  async function run(name, args) {
    const result = await tool(name, args)
    if (result.isError) throw new Error(`subscriptions: ${name} failed: ${JSON.stringify(result.body)}`)
    return result.body
  }

  const source = 'smoke-brand'
  const target = 'smoke-poster'
  for (const slug of [target, source]) {
    const dir = join(temp, slug)
    mkdirSync(join(dir, 'src'), { recursive: true })
    const publish = slug === source
    writeFileSync(join(dir, 'src/index.ts'), `import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'
export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']
export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: '${slug}', title: '${slug}', about: 'A widget for a check of berberine.',
    program: 'root = Card([Stat("Hue", s.hue)])\\ns = Query("get", {}, {hue: 0})',
    initialState: { hue: ${publish ? 34 : 0} },
    ${publish ? '' : `subscriptions: [{ source: '${source}', query: 'get', mutation: 'paint' }],`}
    actions: [
      { name: 'get', kind: 'query', description: 'Give the hue.', shared: ${publish}, handler: (_, w) => w.state },
      { name: 'paint', kind: 'mutation', description: 'Set the hue.', args: z.object({ value: z.object({ hue: z.number() }) }),
        handler: ({ value }, w) => w.update(() => value) },
    ],
  })
}
`)
    await run('widget_install', { dir })
  }
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const page = await findWidgetPage(target, soon())
  if (!page) return 'subscriptions: missing poster window'
  for (const hue of [34, 125]) {
    if (hue === 125) await run('widget_call', { slug: source, action: 'paint', args: { value: { hue } }, requestId: 'paint-125' })
    const shown = await pollWidget(page, soon(), (value) => value.count === String(hue))
    note(`subscriptions: poster expected ${hue}, got ${JSON.stringify(shown.value)}`)
    if (!shown.ok) return `subscriptions: poster did not show ${hue}`
  }
  for (const slug of [target, source]) await run('widget_remove', { slug })
}
