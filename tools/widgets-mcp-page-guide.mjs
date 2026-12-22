/**
 * The guide of widget_guide with mode create for tools/widgets-mcp.mjs (agent_library.guide.one_way): one guide for the
 * host half and the page, with no OpenUI text. The list has each part of berberine/shell/src/ui/, and with the argument
 * parts the tool gives the props of those parts (kit_components.guide).
 */
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const UI = fileURLToPath(new URL('../berberine/shell/src/ui', import.meta.url))
const OPENUI = ['@Run', 'Mutation(', '## Syntax Rules', 'OpenUI', 'ENTIRE response']

/** Runs the part with the MCP client of the check, its reader of an answer, and its `check`. */
export async function pageGuidePart(client, body, check) {
  const guide = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'create' } }))
  const text = guide?.guide ?? ''
  const parts = {
    host: text.includes('# The host half: src/index.ts') && text.includes('ctx.widgets.register') && text.includes('interface WidgetContext'),
    program: text.includes('root = Card([Steps(s.count)])') && text.includes('s = Query("get", {}, {count: null})'),
    folder: text.includes('page/index.html') && text.includes('page/main.tsx') && text.includes('brne-core'),
    contract: text.includes('ChildProps') && text.includes('CATALOG_ID') && text.includes('catalog'),
    imports: text.includes('@berberine/shell/library') && text.includes('@berberine/shell/ui/*') && text.includes('zod'),
    component: text.includes('defineComponent') && text.includes('z.object('),
    gates: ['page-files', 'page-types', 'page-build', 'page-render', 'render-error', 'not-ready', 'lost-core-styles', 'wrong-catalog', 'load-failed', 'wider than the window'].every((word) => text.includes(word)),
    see: text.includes('widget_describe') && text.includes('widget_screenshot'),
    template: text.includes('widget_template with a slug, a title, and a brief'),
    skin: text.includes('only the skin tokens') && text.includes('page/styles.css lists them'),
    // agent_library.guide.design: the design rules come in a field of their own.
    design: (guide?.design ?? '').startsWith('# Designing a widget'),
    noOpenUi: OPENUI.every((word) => !text.includes(word)),
  }
  check('widget_guide with mode create gives one guide for the host half and the page, with no OpenUI text, in at most 20,500 characters',
    !guide?.error && text.length > 0 && text.length <= 20_500 && Object.values(parts).every(Boolean), `${String(text.length)} characters, parts ${JSON.stringify(parts)}`)
  const kitLine = text.split('\n').find((line) => line.startsWith('alert, ')) ?? ''
  // closable-tabs-item.tsx is a piece of closable-tabs.tsx, marked @internal.
  const kitFiles = readdirSync(UI).filter((file) => file.endsWith('.tsx') && file !== 'closable-tabs-item.tsx').map((file) => file.slice(0, -4)).sort()
  check('widget_guide with mode create lists each part of the widget kit', kitFiles.length > 40 && kitLine === kitFiles.join(', '),
    `missing ${kitFiles.filter((file) => !kitLine.split(', ').includes(file)).join(', ') || 'none'}`)
  const asked = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'create', parts: ['stat', '@berberine/shell/ui/list.tsx', 'no-part'] } }))
  check('widget_guide with parts gives the props of those parts and no guide, and names the parts when one is unknown',
    asked?.guide === undefined && JSON.stringify(Object.keys(asked?.parts ?? {})) === JSON.stringify(['@berberine/shell/ui/stat.tsx', '@berberine/shell/ui/list.tsx']) && asked.parts['@berberine/shell/ui/stat.tsx'].includes('changeTone?: "default" | "success"') && asked.parts['@berberine/shell/ui/list.tsx'].includes('onPress?: () => void') && JSON.stringify(asked.unknown) === '["no-part"]' && kitFiles.every((file) => asked.nextStep.includes(file)),
    JSON.stringify(asked)?.slice(0, 400))
  const retired = await client.callTool({ name: 'widget_guide', arguments: { mode: 'library' } })
  check('widget_guide with the old mode library gives invalid-args, and the next step names the modes', retired.isError === true && body(retired)?.error?.code === 'invalid-args' && /interact, create, window, or memory/.test(body(retired)?.error?.nextStep ?? ''), JSON.stringify(body(retired)))
}
