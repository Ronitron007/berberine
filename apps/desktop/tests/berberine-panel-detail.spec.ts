/**
 * Settings… of a dock item (dock.window.menu): the loop of Electron main that sends the detail event to the page of the
 * panel until the page shows the detail. The page mounts its list only after the first show of the panel, so the first
 * events can find no listener (finding event_before_mount of the review of #377).
 */
import { describe, expect, it, vi } from 'vitest'
import { DETAIL_DEADLINE_MS, DETAIL_RETRY_MS, detailScript, PANEL_DETAIL_EVENT, showPanelDetail } from '../src/berberine-panel-detail.ts'

/** Run the script against a page window and a page document whose open row has the slug `open`. */
function runScript(script: string, open: string | undefined) {
  const events: CustomEvent[] = []
  const page = { dispatchEvent: (event: CustomEvent) => { events.push(event); return true } }
  const document = { querySelector: () => (open === undefined ? null : { getAttribute: () => open }) }
  const result: unknown = new Function('window', 'document', `return ${script}`)(page, document)
  return { result, events: events.map(event => [event.type, event.detail]), page }
}

describe('the detail script', () => {
  it('dispatches one event with the slug, and tells if the open detail is the detail of the slug', () => {
    expect(runScript(detailScript('canvas-3d'), undefined)).toMatchObject({ result: false, events: [[PANEL_DETAIL_EVENT, 'canvas-3d']] })
    expect(runScript(detailScript('canvas-3d'), 'sample').result).toBe(false)
    expect(runScript(detailScript('canvas-3d'), 'canvas-3d').result).toBe(true)
  })

  it('keeps a slug with quotes as one string', () => {
    const slug = `a")); window.x = 1; (("`
    const run = runScript(detailScript(slug), undefined)
    expect(run.events).toEqual([[PANEL_DETAIL_EVENT, slug]])
    expect('x' in run.page).toBe(false)
  })
})

describe('the loop', () => {
  const clock = () => {
    let time = 0
    return { now: () => time, wait: vi.fn(async (ms: number) => { time += ms }) }
  }

  it('sends the event again until the page shows the detail, also after a rejected call', async () => {
    const answers = [Promise.resolve(false), Promise.reject(new Error('reload')), Promise.resolve(true)]
    const executeJavaScript = vi.fn(async () => answers.shift())
    const { now, wait } = clock()
    expect(await showPanelDetail(() => ({ executeJavaScript }), 'sample', () => true, wait, now)).toBe(true)
    expect(executeJavaScript).toHaveBeenCalledTimes(3)
    expect(executeJavaScript.mock.calls[0]).toEqual([detailScript('sample')])
    expect(wait.mock.calls).toEqual([[DETAIL_RETRY_MS], [DETAIL_RETRY_MS]])
  })

  it('sends the first event before its first wait', async () => {
    const executeJavaScript = vi.fn(async () => false)
    const loop = showPanelDetail(() => ({ executeJavaScript }), 'sample', () => executeJavaScript.mock.calls.length === 0, async () => {}, () => 0)
    expect(executeJavaScript).toHaveBeenCalledOnce()
    expect(await loop).toBe(false)
  })

  it('stops at the deadline, for a newer request, and with no panel', async () => {
    const executeJavaScript = vi.fn(async () => false)
    const { now, wait } = clock()
    expect(await showPanelDetail(() => ({ executeJavaScript }), 'gone', () => true, wait, now)).toBe(false)
    expect(executeJavaScript).toHaveBeenCalledTimes(DETAIL_DEADLINE_MS / DETAIL_RETRY_MS)
    let current = true
    const stopped = vi.fn(async () => { current = false; return false })
    expect(await showPanelDetail(() => ({ executeJavaScript: stopped }), 'sample', () => current, async () => {}, () => 0)).toBe(false)
    expect(stopped).toHaveBeenCalledOnce()
    expect(await showPanelDetail(() => undefined, 'sample', () => true)).toBe(false)
  })
})
