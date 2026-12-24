import { existsSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { writePageWidget } from './fixtures/page-widget.mjs'
import { pointerClick } from './smoke-main-eye.mjs'

const SLUG = 'smoke-stale'
const ROW = `[data-brne=widget-row][data-slug="${SLUG}"]`

const READ = `JSON.stringify((() => {
  const node = document.querySelector(${JSON.stringify(ROW)})
  if (node === null) return null
  const tools = node.querySelector('.brnem-row-tools')
  return {
    group: node.dataset.group,
    tools: tools === null ? [] : [...tools.children].map((tool) => tool.dataset.brne),
    opacity: tools === null ? null : getComputedStyle(tools).opacity,
  }
})())`

export async function checkStaleRow(h, shoot, shots) {
  const until = Math.min(h.deadline, Date.now() + 180_000)
  const call = await h.mcpClient(h.deadline)
  const tool = async (name, args) => {
    const result = await call('tools/call', { name, arguments: args })
    return { isError: result?.isError === true, body: result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? 'null') }
  }
  const dir = writePageWidget(join(h.temp, SLUG), SLUG)
  const installed = await tool('widget_install', { dir })
  if (installed.isError || installed.body?.application !== 'applied' || typeof installed.body?.page !== 'string') {
    return `main stale: widget_install of the page widget ${SLUG} failed: ${JSON.stringify(installed.body?.error ?? installed.body)}`
  }
  try {
    const poll = (accept) => h.pollPage(h.target, READ, until, accept)
    const fresh = await poll((value) => value?.group === 'on-screen')
    h.note(`main stale fresh=${JSON.stringify(fresh.value)}`)
    if (!fresh.ok || fresh.value.tools.includes('stale-reload')) return `main stale: the row of a page that was just built is not On screen with no Reload of a stale page: ${JSON.stringify(fresh.value)}`

    const slugDir = dirname(installed.body.page)
    const record = join(slugDir, 'page-builds.json')
    const live = readlinkSync(join(slugDir, 'page')).split(/[\\/]/).pop()
    const builds = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')).builds : {}
    writeFileSync(record, `${JSON.stringify({ builds: { ...builds, [live]: '0'.repeat(64) } }, null, 2)}\n`)
    const wrote = await tool('widget_call', { slug: SLUG, action: 'add', args: { by: 1 } })
    if (wrote.isError) return `main stale: widget_call of add failed: ${JSON.stringify(wrote.body)}`
    const marked = await poll((value) => value?.group === 'on-screen' && value.tools.includes('stale-reload'))
    if (!marked.ok) return `main stale: with a stale page, the row does not keep On screen with a Reload of a stale page: ${JSON.stringify(marked.value)}`
    const box = JSON.parse(String(await h.evaluate(h.target.webSocketDebuggerUrl, `JSON.stringify((() => { const node = document.querySelector(${JSON.stringify(`${ROW} [data-brne=row-toggle]`)}); node.scrollIntoView({ block: 'center' }); const box = node.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 } })())`, h.deadline)))
    const session = await h.cdpSession(h.target.webSocketDebuggerUrl, h.deadline)
    try {
      await h.cdpCall(session, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none', buttons: 0, clickCount: 0 })
    } finally {
      session.close()
    }
    const hover = await poll((value) => value?.opacity === '1')
    h.note(`main stale hover=${JSON.stringify(hover.value)}`)
    if (!hover.ok || JSON.stringify(hover.value.tools) !== '["stale-reload","row-turn-off","eye"]') {
      return `main stale: on hover, the row of a stale page does not show Reload before Turn off and the eye: ${JSON.stringify(hover.value)}`
    }
    await shoot('stale.png', h.deadline, shots)

    const clicked = await pointerClick(h, `${ROW} [data-brne=stale-reload]`)
    if (clicked.failed !== undefined) return `main stale: a click on Reload: ${clicked.failed}`
    const cleared = await poll((value) => value?.group === 'on-screen' && !value.tools.includes('stale-reload'))
    h.note(`main stale after Reload=${JSON.stringify(cleared.value)}`)
    if (!cleared.ok) return `main stale: Reload did not build the stale page again and clear its Reload: ${JSON.stringify(cleared.value)}`
    return undefined
  } finally {
    const removed = await tool('widget_remove', { slug: SLUG }).catch((error) => ({ isError: true, body: String(error) }))
    if (removed.isError) h.note(`main stale: widget_remove of ${SLUG}: ${JSON.stringify(removed.body)}`)
  }
}
