/**
 * The page guide of widget_guide for tools/widgets-mcp.mjs: mode library gives the guide, in at most 8,000 characters
 * without the list of the parts of the widget kit (agent_library.guide.text). The list has each part of
 * berberine/shell/src/ui/, and with the argument parts the tool gives the props of those parts (kit_components.guide).
 */
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const UI = fileURLToPath(new URL('../berberine/shell/src/ui', import.meta.url))

/** Runs the part with the MCP client of the check, its reader of an answer, and its `check`. */
export async function libraryGuidePart(client, body, check) {
  const libraryGuide = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'library' } }))
  const lText = libraryGuide?.guide ?? ''
  // agent_library.guide.text: each part of the page guide, with no copy of the create guide. It has at most 8,000 characters
  // without the list of the parts of the widget kit (kit_components.guide).
  const parts = {
    folder: lText.includes('page/index.html') && lText.includes('page/main.tsx') && lText.includes('brne-core'),
    contract: lText.includes('ChildProps') && lText.includes('CATALOG_ID') && lText.includes('catalog'),
    imports: lText.includes('@berberine/shell/library') && lText.includes('@berberine/shell/ui/*') && lText.includes('zod'),
    component: lText.includes('defineComponent') && lText.includes('z.object('),
    gates: ['page-files', 'page-types', 'page-build', 'page-render', 'render-error', 'not-ready', 'lost-core-styles', 'wrong-catalog', 'load-failed', 'no height', 'wider than the window'].every((word) => lText.includes(word)),
    see: lText.includes('widget_describe') && lText.includes('window'),
    create: lText.includes('widget_guide with mode "create"') && !lText.includes('interface WidgetContext'),
    // agent_library.guide.design: the design rules come in a field of their own.
    design: (libraryGuide?.design ?? '').startsWith('# Designing a widget'),
    // skins.agents: one short line sends the agent to the skin tokens that page/styles.css lists.
    skin: lText.includes('only the skin tokens') && lText.includes('page/styles.css lists them'),
  }
  const kitLines = [...lText.matchAll(/^- ([a-z-]+)\.tsx(?=[:.] )(.*)$/gmu)]
  const written = lText.length - kitLines.reduce((sum, [line]) => sum + line.length + 1, 0)
  check('widget_guide with mode library gives the page guide with each part, in at most 8,000 characters without the list of the parts', !libraryGuide?.error && lText.length > 0 && written <= 8000 && Object.values(parts).every(Boolean),
    `${String(written)} characters, and ${String(lText.length)} with the list, parts ${JSON.stringify(parts)}`)
  // closable-tabs-item.tsx is a piece of closable-tabs.tsx, marked @internal.
  const kitFiles = readdirSync(UI).filter((file) => file.endsWith('.tsx') && file !== 'closable-tabs-item.tsx').map((file) => file.slice(0, -4)).sort()
  check('widget_guide with mode library lists each part of the widget kit, with a line that says what it is for', kitFiles.length > 40 && JSON.stringify(kitLines.map(([, name]) => name)) === JSON.stringify(kitFiles) && kitLines.every(([, , line]) => /\. [A-Z].*\.$/u.test(line)),
    `missing ${kitFiles.filter((file) => !kitLines.some(([, name]) => name === file)).join(', ') || 'none'}`)
  const asked = body(await client.callTool({ name: 'widget_guide', arguments: { mode: 'library', parts: ['stat', '@berberine/shell/ui/list.tsx', 'no-part'] } }))
  check('widget_guide with parts gives the props of those parts and no guide, and names the parts when one is unknown',
    asked?.guide === undefined && JSON.stringify(Object.keys(asked?.parts ?? {})) === JSON.stringify(['@berberine/shell/ui/stat.tsx', '@berberine/shell/ui/list.tsx']) && asked.parts['@berberine/shell/ui/stat.tsx'].includes('changeTone?: "default" | "success"') && asked.parts['@berberine/shell/ui/list.tsx'].includes('onPress?: () => void') && JSON.stringify(asked.unknown) === '["no-part"]' && kitFiles.every((file) => asked.nextStep.includes(file)),
    JSON.stringify(asked)?.slice(0, 400))
}
