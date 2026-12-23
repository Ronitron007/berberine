import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const ACTIVITY_SHOTS = join(tmpdir(), 'berberine-main-activity')
const WIDGETS_TAB = 0
const ACTIVITY_TAB = 1

const READ = `JSON.stringify((() => {
  const text = (selector, from = document) => from.querySelector(selector)?.textContent ?? null
  const panel = document.querySelector('[data-brne=activity]')
  const bar = document.querySelector('.brnem-tabbar')
  return {
    active: text('[data-brne=tab][data-state=active]'),
    barFits: bar !== null && bar.scrollWidth <= bar.clientWidth && bar.getBoundingClientRect().right <= innerWidth,
    rows: [...document.querySelectorAll('[data-brne=call]')].map((node) => ({ id: node.dataset.id, name: text('.brnem-call-name', node), agent: text('[data-brne=call-agent]', node), result: text('[data-brne=call-result]', node), failed: node.dataset.failed })),
    switchOn: panel?.querySelector('[data-brne=record-calls]:not(:disabled)')?.getAttribute('aria-checked') ?? null,
    problem: text('[data-brne=main-problem]', panel ?? document.createElement('div')),
    sent: text('[data-brne=call-sent]'), received: text('[data-brne=call-received]'),
    asks: document.querySelector('[data-brne=calls-clear-confirm]') !== null,
    empty: text('[data-brne=calls-empty]'),
  }
})())`

export async function checkMainActivity({ target, deadline, note, evaluate, pressMainTab, shootMain, mcpClient }) {
  const soon = () => Math.min(deadline, Date.now() + 15_000)
  const run = (expression) => evaluate(target.webSocketDebuggerUrl, expression, deadline)
  const click = (selector) => run(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); node?.click(); return node !== null })()`)
  const until = async (test) => {
    let value
    for (const end = soon(); Date.now() < end; await delay(200)) {
      value = JSON.parse(String(await run(READ)))
      if (test(value)) return { ok: true, value }
    }
    return { ok: false, value }
  }
  const call = await mcpClient(deadline)
  const mark = `smoke-${randomUUID()}`
  const failing = () => call('tools/call', { name: 'widget_call', arguments: { slug: mark, action: 'read', args: {} } })
  const isMarked = (row) => row.name === `widget_call · ${mark} · read`

  await failing()
  await pressMainTab(target, ACTIVITY_TAB, deadline)
  const opened = await until((value) => value.active === 'Activity' && value.rows.some(isMarked))
  const row = opened.value?.rows.find(isMarked)
  note(`main activity=${JSON.stringify({ active: opened.value?.active, barFits: opened.value?.barFits, row, problem: opened.value?.problem })}`)
  if (!opened.ok) return `main: the Activity tab does not show the call of the check: ${JSON.stringify(opened.value)}`
  if (!opened.value.barFits) return 'main: the tab bar does not fit its tabs and Quit'
  if (row.failed !== 'true' || row.result !== 'unknown-widget') return `main: the refused call does not show as an error: ${JSON.stringify(row)}`
  if (opened.value.switchOn !== 'true') return `main: Record calls is not on: ${JSON.stringify(opened.value.switchOn)}`
  await shootMain('activity.png', deadline, ACTIVITY_SHOTS)

  const count = opened.value.rows.filter(isMarked).length
  await failing()
  const live = await until((value) => value.rows.filter(isMarked).length === count + 1)
  if (!live.ok) return 'main: a new call does not show while the Activity tab is open'

  await click(`[data-brne=call][data-id="${row.id}"]`)
  const detail = await until((value) => value.sent?.includes(mark) === true && value.received?.includes('unknown-widget') === true)
  if (!detail.ok) return `main: the open call does not show what was sent and what came back: ${JSON.stringify(detail.value)}`
  await shootMain('activity-call.png', deadline, ACTIVITY_SHOTS)
  await click('[data-brne=call-back]')

  await click('[data-brne=record-calls]')
  if (!(await until((value) => value.switchOn === 'false')).ok) return 'main: Record calls does not turn off'
  await click('[data-brne=record-calls]')
  if (!(await until((value) => value.switchOn === 'true')).ok) return 'main: Record calls does not turn on again'

  await click('[data-brne=calls-clear]')
  const asked = await until((value) => value.asks)
  if (!asked.ok || asked.value.rows.length === 0) return `main: Clear does not ask before it deletes: ${JSON.stringify(asked.value)}`
  await click('[data-brne=calls-clear-confirm-button]')
  const cleared = await until((value) => value.empty !== null && value.rows.length === 0)
  if (!cleared.ok) return `main: the calls still show after Clear: ${JSON.stringify(cleared.value)}`
  await pressMainTab(target, WIDGETS_TAB, deadline)
  return undefined
}
