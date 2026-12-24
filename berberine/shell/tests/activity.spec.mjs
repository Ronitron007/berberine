import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => ({ visible: true }))
vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => page.visible }))

let ActivityView
let PanelTabs
let CallProvider
let text
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.getAnimations ??= () => []
  ;({ ActivityView } = await import('../src/main-widget/activity.tsx'))
  ;({ PanelTabs } = await import('../src/main-widget/library.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
  text = await import('../src/main-widget/activity-text.ts')
})

const NOW = new Date(2026, 11, 24, 12, 0, 0).getTime()
let mounted
beforeEach(() => {
  page.visible = true
  vi.useFakeTimers({ now: NOW, toFake: ['setTimeout', 'clearTimeout', 'Date'] })
})
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
  vi.useRealTimers()
})

const ended = (result, durationMs = 12.4) => ({ kind: 'ended', result, durationMs })
const callRow = (id, extra = {}) => ({ id, time: new Date(NOW - 5000).toISOString(), agent: 'Claude Code', tool: 'widget_call', widget: 'notes', action: 'write', state: ended('ok'), failed: false, ...extra })
const listOf = (calls, extra = {}) => ({ ok: true, calls, matching: calls.length, recorded: calls.length, agents: ['Claude Code', 'Cursor'], widgets: ['notes'], recording: { on: true }, eventsFolder: '/home/berberine/events', ...extra })
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

async function mount(answers, element = h(ActivityView, { shown: true })) {
  const calls = []
  const tools = {
    callTool: async ({ name, arguments: args }) => {
      calls.push({ name, args })
      const answer = typeof answers[name] === 'function' ? answers[name](args) : answers[name]
      return { content: [], structuredContent: await answer }
    },
  }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const draw = (next) => { act(() => { root.render(h(CallProvider, { tools }, next)) }) }
  draw(element)
  mounted = { root, node }
  await settle()
  const find = (name) => node.querySelector(`[data-brne="${name}"]`)
  const click = async (target) => { act(() => { (typeof target === 'string' ? find(target) : target).click() }); await settle() }
  return { node, calls, draw, find, click, rows: () => [...node.querySelectorAll('[data-brne=call]')], count: (name) => calls.filter((call) => call.name === name).length }
}

describe('the rows of the Activity tab', () => {
  it('show the time, the agent, the tool with widget and action, the duration, and the result', async () => {
    const { rows } = await mount({ calls: listOf([callRow('a')]) })
    const [row] = rows()
    expect(row.querySelector('.brnem-call-time').textContent).toBe('11:59:55')
    expect(row.querySelector('.brnem-call-name').textContent).toBe('widget_call · notes · write')
    expect(row.querySelector('[data-brne=call-agent]').textContent).toBe('Claude Code')
    expect(row.querySelector('[data-brne=call-taken]').textContent).toBe('12 ms')
    expect(row.querySelector('[data-brne=call-result]').textContent).toBe('ok')
    expect(row.dataset.failed).toBe('false')
  })

  it('mark an error and a cut off call, name a lost result, and show a running call with its time so far', async () => {
    const { rows } = await mount({ calls: listOf([callRow('run', { state: { kind: 'running' } }), callRow('bad', { state: ended('invalid-args'), failed: true }), callRow('cut', { state: { kind: 'cut-off' }, failed: true }), callRow('lost', { state: { kind: 'end-lost' } })]) })
    expect(rows().map((row) => [row.querySelector('[data-brne=call-result]').textContent, row.dataset.failed, row.querySelector('[data-brne=call-taken]')?.textContent])).toEqual([
      ['running', 'false', '5 s'], ['invalid-args', 'true', '12 ms'], ['cut off', 'true', undefined], ['result not recorded', 'false', undefined],
    ])
  })

  it('stand under their day', async () => {
    const day = 24 * 60 * 60 * 1000
    const { node } = await mount({ calls: listOf([callRow('a'), callRow('b', { time: new Date(NOW - day).toISOString() })]) })
    expect([...node.querySelectorAll('.brnem-group-head')].map((head) => head.textContent)).toEqual(['Today', 'Yesterday'])
  })

  it('keep the whole name of an agent with a very long name in the title', async () => {
    const agent = 'An agent with a very long name '.repeat(4).trim()
    const { find } = await mount({ calls: listOf([callRow('a', { agent })]) })
    expect(find('call-agent').title).toBe(agent)
  })

  it('tell that 200 calls are not all of them', async () => {
    const calls = Array.from({ length: 200 }, (_, index) => callRow(`c${String(index)}`))
    const { rows, find } = await mount({ calls: listOf(calls, { matching: 1234, recorded: 1234 }) })
    expect(rows()).toHaveLength(200)
    expect(find('calls-more').textContent).toContain('The newest 200 of 1,234 calls')
  })
})

describe('the states of the Activity tab', () => {
  it('shows that it loads', async () => {
    const { find } = await mount({ calls: new Promise(() => {}) })
    expect(find('calls-loading')).not.toBeNull()
  })

  it('says that no call came yet, with no filters and with Clear off', async () => {
    const { find } = await mount({ calls: listOf([]) })
    expect(find('calls-empty').textContent).toContain('No calls yet')
    expect(find('call-filters')).toBeNull()
    expect(find('calls-clear').disabled).toBe(true)
  })

  it('says that recording is off, with and with no calls', async () => {
    const empty = await mount({ calls: listOf([], { recording: { on: false } }) })
    expect(empty.find('calls-empty').textContent).toContain('Recording is off')
    act(() => { mounted.root.unmount() })
    const { find, rows } = await mount({ calls: listOf([callRow('a')], { recording: { on: false } }) })
    expect(find('calls-off')).not.toBeNull()
    expect(rows()).toHaveLength(1)
  })

  it('shows why no call is recorded, and turns the switch off', async () => {
    const { find } = await mount({ calls: listOf([callRow('a')], { recording: { on: false, problem: { code: 'write-failed', message: 'The disk is full.' } } }) })
    expect(find('recording-problem').textContent).toBe('The disk is full.')
    expect(find('record-calls').disabled).toBe(true)
  })

  it('shows an error of the read, keeps the rows, and goes on when a read works again', async () => {
    let answer = listOf([callRow('a')])
    const { find, rows } = await mount({ calls: () => answer })
    answer = { ok: false, code: 'calls-unreadable', message: 'The folder can not be read.' }
    await settle(1000)
    expect(find('main-problem').textContent).toBe('The folder can not be read.')
    expect(rows()).toHaveLength(1)
    answer = listOf([callRow('b'), callRow('a')])
    await settle(1000)
    expect(find('main-problem')).toBeNull()
    expect(rows()).toHaveLength(2)
  })

  it('shows an error of the first read', async () => {
    const { find } = await mount({ calls: { ok: false, code: 'unavailable', message: 'This host records no calls.' } })
    expect(find('main-problem').textContent).toBe('This host records no calls.')
    expect(find('calls-loading')).toBeNull()
  })
})

describe('the filters', () => {
  it('send Only errors to the host, and Show all calls takes it back when no call matches', async () => {
    const { node, calls, find, click, rows } = await mount({ calls: (args) => args.failed === true ? listOf([], { recorded: 3 }) : listOf([callRow('a')]) })
    const toggle = [...node.querySelectorAll('button')].find((button) => button.textContent === 'Only errors')
    await click(toggle)
    expect(calls.at(-1)).toEqual({ name: 'calls', args: { failed: true } })
    expect(find('calls-empty').textContent).toContain('No call matches the filters')
    expect(find('call-filters')).not.toBeNull()
    await click('calls-show-all')
    expect(calls.at(-1)).toEqual({ name: 'calls', args: {} })
    expect(rows()).toHaveLength(1)
  })

  it.each([['Agent', 'Cursor', { agent: 'Cursor' }], ['Widget', 'notes', { widget: 'notes' }]])('send one name of %s to the host', async (label, name, args) => {
    const { node, calls } = await mount({ calls: listOf([callRow('a')]) })
    const box = [...node.querySelectorAll('[role=combobox]')].find((one) => document.getElementById(one.getAttribute('aria-labelledby'))?.textContent === label || one.getAttribute('aria-label') === label)
    act(() => { box.focus() })
    act(() => { box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })) })
    await settle(50)
    const option = [...document.querySelectorAll('[role=option]')].find((one) => one.textContent === name)
    act(() => {
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) option.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
    })
    await settle(50)
    expect(calls.at(-1)).toEqual({ name: 'calls', args })
  })
})

describe('an open call', () => {
  const contents = (extra = {}) => ({ ok: true, call: callRow('a'), version: '1.2.3', sent: { text: '{"slug":"notes","args":{"note":"one\\ntwo"}}', bytes: 42 }, received: [{ type: 'text', text: 'saved', bytes: 5 }], ...extra })
  const open = async (call) => {
    const view = await mount({ calls: listOf([callRow('a')]), call })
    await view.click('call')
    return view
  }

  it('shows what was sent with line breaks and what came back, and Back gives the focus back to the row', async () => {
    const { calls, find, click } = await open(contents())
    expect(calls.at(-1)).toEqual({ name: 'call', args: { id: 'a' } })
    expect(find('call-sent').querySelector('pre').textContent).toBe('{\n  "slug": "notes",\n  "args": {\n    "note": "one\n      two"\n  }\n}')
    expect(find('call-received').querySelector('pre').textContent).toBe('saved')
    expect(find('call-sent-copy')).not.toBeNull()
    expect(document.activeElement).toBe(find('call-back'))
    await click('call-back')
    expect(find('call-detail')).toBeNull()
    expect(document.activeElement).toBe(find('call'))
  })

  it('reads a call that ended one time, and stops the list', async () => {
    const { count } = await open(contents())
    const lists = count('calls')
    await settle(5000)
    expect([count('call'), count('calls')]).toEqual([1, lists])
  })

  it('follows a running call to its end', async () => {
    let answer = contents({ call: callRow('a', { state: { kind: 'running' } }), received: undefined })
    const { find, count } = await open(() => answer)
    expect(find('call-no-answer').textContent).toContain('still runs')
    answer = contents()
    await settle(1000)
    expect(find('call-status').textContent).toBe('ok')
    expect(find('call-received').querySelector('pre').textContent).toBe('saved')
    await settle(3000)
    expect(count('call')).toBe(2)
  })

  it('tells the real size of a cut text, and lays out its JSON', async () => {
    const { find } = await open(contents({ received: [{ type: 'text', text: '{"rows":[1,2', bytes: 3 * 1024 * 1024, cut: true }] }))
    expect(find('call-cut').textContent).toBe('Cut. The whole text has 3 MB, and the first 12 bytes are here.')
    expect(find('call-received').querySelector('pre').textContent).toBe('{\n  "rows": [\n    1,\n    2')
  })

  it('tells the size of an image', async () => {
    const { find } = await open(contents({ received: [{ type: 'image', mimeType: 'image/png', width: 1280, height: 960, bytes: 2048 }] }))
    expect(find('call-image').textContent).toContain('Image, 1280 × 960, 2 KB.')
    expect(find('call-received-copy')).toBeNull()
  })

  it.each([
    [{ kind: 'cut-off' }, 'berberine stopped before the call ended'],
    [{ kind: 'end-lost' }, 'The call ended, but berberine could not write its answer'],
    [ended('ok'), 'recording was off when the call ended'],
  ])('tells why an answer is missing: %o', async (state, reason) => {
    const { find } = await open(contents({ call: callRow('a', { state }), received: undefined }))
    expect(find('call-no-answer').textContent).toContain(reason)
  })

  it('tells that a call is gone', async () => {
    const { find } = await open({ ok: false, code: 'unknown-call', message: 'This call is not in the records any more.' })
    expect(find('main-problem').textContent).toBe('This call is not in the records any more.')
  })
})

describe('the switch and Clear', () => {
  it('turns recording off through the host, and shows a refusal', async () => {
    let on = true
    let refused = false
    const { calls, find, click } = await mount({ calls: () => listOf([callRow('a')], { recording: { on } }), setTraceCalls: (args) => {
      if (refused) return { ok: false, code: 'write-failed', message: 'The settings file can not be written.' }
      on = args.on
      return { ok: true, on }
    } })
    expect(find('record-calls').getAttribute('aria-checked')).toBe('true')
    await click('record-calls')
    expect(calls).toContainEqual({ name: 'setTraceCalls', args: { on: false } })
    expect(find('record-calls').getAttribute('aria-checked')).toBe('false')
    refused = true
    await click('record-calls')
    expect(find('record-calls').getAttribute('aria-checked')).toBe('false')
    expect(find('recording').textContent).toContain('The settings file can not be written.')
  })

  it('asks one time before it deletes, and Cancel and Escape delete nothing', async () => {
    let kept = [callRow('a'), callRow('b')]
    const { node, count, find, click, rows } = await mount({ calls: () => listOf(kept), clearCalls: () => { kept = []; return { ok: true, cleared: true } } })
    expect(node.textContent).toContain('Calls can hold private text. This also records when widgets open and change, with no text. Kept on this computer.')
    await click('calls-clear')
    expect(find('calls-clear-confirm').textContent).toContain('Delete all 2 recorded calls? You can not undo this.')
    expect(find('events-stay').textContent).toBe('The list of when widgets open and change stays. It is in /home/berberine/events')
    expect(document.activeElement).toBe(find('calls-clear-cancel'))
    await click('calls-clear-cancel')
    expect(document.activeElement).toBe(find('calls-clear'))
    await click('calls-clear')
    act(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    expect(find('calls-clear-confirm')).toBeNull()
    expect(count('clearCalls')).toBe(0)
    await click('calls-clear')
    await click('calls-clear-confirm-button')
    expect(count('clearCalls')).toBe(1)
    expect(rows()).toHaveLength(0)
    expect(find('calls-empty').textContent).toContain('No calls yet')
  })
})

describe('the work of the Activity tab', () => {
  it('shows a new call while the tab is open, and never reads two times at once', async () => {
    const answers = [listOf([callRow('b'), callRow('a')]), listOf([callRow('a')])]
    let running = 0
    let most = 0
    const { rows, count } = await mount({ calls: async () => {
      running += 1
      most = Math.max(most, running)
      await new Promise((done) => { setTimeout(done, 3000) })
      running -= 1
      return answers.length > 1 ? answers.pop() : answers[0]
    } })
    await settle(3000)
    expect(rows()).toHaveLength(1)
    await settle(4000)
    expect(rows()).toHaveLength(2)
    expect([count('calls'), most]).toEqual([2, 1])
  })

  it('reads nothing while the page is hidden', async () => {
    const { count, draw } = await mount({ calls: listOf([callRow('a')]) })
    page.visible = false
    draw(h(ActivityView, { shown: true }))
    const before = count('calls')
    await settle(5000)
    expect(count('calls')).toBe(before)
  })

  it('reads nothing before its tab shows, and nothing after another tab shows', async () => {
    const { mainLibrary } = await import('../src/main-widget/library.tsx')
    const Activity = mainLibrary.components.CallActivity.component
    const tabs = [{ value: '0', title: 'Widgets', children: null }, { value: '1', title: 'Activity', children: 'activity' }]
    const { node, count, rows } = await mount({ calls: listOf([callRow('a')]) }, h(PanelTabs, { title: 'berberine', tabs, render: (children) => children === 'activity' ? h(Activity, { props: {} }) : null }))
    const press = async (index) => {
      act(() => { node.querySelectorAll('[data-brne=tab]')[index].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })) })
      await vi.dynamicImportSettled()
      await settle(100)
    }
    await settle(3000)
    expect(count('calls')).toBe(0)
    await press(1)
    await vi.waitFor(async () => {
      await settle()
      expect(rows()).toHaveLength(1)
    }, { timeout: 4000 })
    await press(0)
    const before = count('calls')
    await settle(5000)
    expect(count('calls')).toBe(before)
    await press(1)
    expect(count('calls')).toBe(before + 1)
  })
})

describe('the texts', () => {
  it('give a size and a duration that a person can read', () => {
    expect([0, 1, 1023, 1536, 5 * 1024 * 1024].map((bytes) => text.sizeText(bytes))).toEqual(['0 bytes', '1 byte', '1023 bytes', '1.5 KB', '5 MB'])
    expect(text.durationText(0.4)).toBe('<1 ms')
  })

  it('leave a text that is not JSON as it is', () => {
    for (const plain of ['[note] call {later}', '{ not json }', 'hello', '']) expect(text.readableText(plain, false)).toBe(plain)
  })

  it('keep each character of a JSON text that is not white space between the parts', () => {
    const value = { a: [], b: {}, c: 'x, y: {z} \\ "q"', d: [1, -2.5e3, null, true], e: { f: [{}] } }
    expect(JSON.parse(text.readableText(JSON.stringify(value), false))).toEqual(value)
    expect(text.readableText('{"a":[],"b":1}', false)).toBe('{\n  "a": [],\n  "b": 1\n}')
  })
})
