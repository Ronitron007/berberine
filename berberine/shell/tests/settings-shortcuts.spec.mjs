/**
 * The section Shortcuts of the Settings tab of main (spec window_manager, part window_manager.shortcuts.change, unit
 * wm.shortcuts). Change asks Electron main to stop the keys first, and only then the page records. The recorder of
 * @tanstack/react-hotkeys gives the physical code with ⌥ down, so the page sends `KeyK` and the modifiers of the press,
 * and Electron main checks them. Escape, Backspace, and the time limit of 30 s each stop the recording and call
 * the action shortcut with stop-record. A recording does not start when Electron main refuses it, and the refusal shows in the row.
 * The row Switch widgets (spec switcher, part switcher.settings) shows its next key and tells how to use both keys.
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let ShortcutsView
let CallProvider
beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  ;({ ShortcutsView } = await import('../src/main-widget/shortcuts.tsx'))
  ;({ CallProvider } = await import('@berberine/widget-kit'))
})

let mounted
afterEach(() => {
  act(() => { mounted?.root.unmount() })
  mounted?.node.remove()
  mounted = undefined
})

const row = (id, name, accelerator, keys) => ({ id, name, accelerator, keys, status: 'on', isDefault: true })
const shortcuts = {
  ok: true,
  available: true,
  rows: [row('front', 'Bring all to front', 'Control+Alt+Command+B', ['⌃', '⌥', '⌘', 'B']), row('minimise', 'Minimise all', 'Control+Alt+Command+M', ['⌃', '⌥', '⌘', 'M']), row('switcher', 'Switch widgets', 'Control+Alt+Right', ['⌃', '⌥', '→'])],
  recording: null,
  file: '/home/berberine/shortcuts.json',
}

/** Mount the section with a host stub that records each call and answers with `answer(name)`. */
function mount(answer = () => ({ state: shortcuts })) {
  const calls = []
  const tools = { callTool: ({ name, arguments: args }) => { calls.push({ name, args }); return Promise.resolve({ content: [], structuredContent: answer(name) }) } }
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => { root.render(h(CallProvider, { tools }, h(ShortcutsView, { shortcuts, refresh: () => {} }))) })
  mounted = { root, node }
  return { node, calls }
}

/** The change of each call of the action `shortcut`. */
const ops = (calls) => calls.map((call) => (call.name === 'shortcut' ? call.args.op : call.name))

const tick = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })

/** Dispatch one key press on the document, as the browser does with ⌥ down: `key` is the typed character. */
function press(init) {
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
    document.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }))
  })
}

describe('window_manager.shortcuts.change: the section Shortcuts', () => {
  it('shows the note about a key that another app also uses, and a key that is not available', () => {
    const refused = { ...shortcuts, rows: [{ ...shortcuts.rows[0], status: 'refused' }, ...shortcuts.rows.slice(1)] }
    const node = document.createElement('div')
    document.body.append(node)
    const root = createRoot(node)
    const tools = { callTool: () => Promise.resolve({ content: [], structuredContent: { state: refused } }) }
    act(() => { root.render(h(CallProvider, { tools }, h(ShortcutsView, { shortcuts: refused, refresh: () => {} }))) })
    mounted = { root, node }
    expect(node.querySelector('[data-brne=shortcuts-clash-note]')?.textContent).toBe('If another app uses the same key, both react.')
    expect(node.querySelector('[data-brne=shortcut][data-id=front] [data-brne=shortcut-refused]')?.textContent).toContain('This key is not available')
    expect(node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-refused]')).toBe(null)
  })

  it('shows the keys of the switcher, and records new modifiers with →', async () => {
    const { node, calls } = mount()
    const switcher = node.querySelector('[data-brne=shortcut][data-id=switcher]')
    expect(switcher.textContent).toContain('Switch widgets')
    expect([...switcher.querySelectorAll('kbd')].map((cap) => cap.textContent)).toEqual(['⌃', '⌥', '→'])
    expect(switcher.querySelector('[data-brne=shortcut-hint]').textContent).toBe('Hold, then press → or ← to choose. Let go to open.')
    expect(node.querySelectorAll('[data-brne=shortcut-hint]')).toHaveLength(1)
    switcher.querySelector('[data-brne=shortcut-change]').click()
    await tick()
    expect(switcher.querySelector('[data-brne=shortcut-keys]').textContent).toBe('Press the new keys, then →.')
    press({ key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, ctrlKey: true, metaKey: true })
    await tick()
    expect(calls[1].args).toEqual({ op: 'set', id: 'switcher', key: { code: 'ArrowRight', control: true, alt: false, shift: false, meta: true } })
  })

  it('records ⌃⌥⌘K by its physical code after Electron main stops the keys', async () => {
    const { node, calls } = mount()
    node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]').click()
    await tick()
    expect(ops(calls)).toEqual(['record'])
    expect(calls[0].args).toEqual({ op: 'record', id: 'minimise' })
    expect(node.querySelector('[data-brne=settings-shortcuts]').dataset.recording).toBe('minimise')
    // On macOS, ⌥K types ˚: the recorder must still give the physical code.
    press({ key: '˚', code: 'KeyK', keyCode: 75, ctrlKey: true, altKey: true, metaKey: true })
    await tick()
    expect(ops(calls)).toEqual(['record', 'set'])
    expect(calls[1].args).toEqual({ op: 'set', id: 'minimise', key: { code: 'KeyK', control: true, alt: true, shift: false, meta: true } })
    expect(node.querySelector('[data-brne=settings-shortcuts]').dataset.recording).toBe('')
  })

  it('sends ⌥⇧K to Electron main, which checks it', async () => {
    const { node, calls } = mount()
    node.querySelector('[data-brne=shortcut][data-id=front] [data-brne=shortcut-change]').click()
    await tick()
    press({ key: '', code: 'KeyK', keyCode: 75, altKey: true, shiftKey: true })
    await tick()
    expect(calls[1]).toEqual({ name: 'shortcut', args: { op: 'set', id: 'front', key: { code: 'KeyK', control: false, alt: true, shift: true, meta: false } } })
  })

  it('stops the recording at Escape and sends stop-record', async () => {
    const { node, calls } = mount()
    node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]').click()
    await tick()
    press({ key: 'Escape', code: 'Escape', keyCode: 27 })
    await tick()
    expect(ops(calls)).toEqual(['record', 'stop-record'])
    expect(node.querySelector('[data-brne=settings-shortcuts]').dataset.recording).toBe('')
  })

  it('stops the recording at Backspace with no modifier, and the controls work again', async () => {
    const { node, calls } = mount()
    node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]').click()
    await tick()
    press({ key: 'Backspace', code: 'Backspace', keyCode: 8 })
    await tick()
    expect(ops(calls)).toEqual(['record', 'stop-record'])
    expect(node.querySelector('[data-brne=settings-shortcuts]').dataset.recording).toBe('')
    expect(node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]').disabled).toBe(false)
  })

  it('stops the recording after the time limit of 30 s, as Electron main does', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const { node, calls } = mount()
      node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]').click()
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      expect(node.querySelector('[data-brne=settings-shortcuts]').dataset.recording).toBe('minimise')
      await act(async () => { await vi.advanceTimersByTimeAsync(29_999) })
      expect(ops(calls)).toEqual(['record'])
      await act(async () => { await vi.advanceTimersByTimeAsync(1) })
      expect(ops(calls)).toEqual(['record', 'stop-record'])
      expect(node.querySelector('[data-brne=settings-shortcuts]').dataset.recording).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not record when Electron main refuses the recording, and shows the refusal in the row', async () => {
    const { node, calls } = mount(() => ({ ok: false, code: 'bad-file', message: 'the shortcut file does not parse' }))
    node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]').click()
    await tick()
    press({ key: 'k', code: 'KeyK', keyCode: 75, ctrlKey: true, metaKey: true })
    await tick()
    expect(ops(calls)).toEqual(['record'])
    expect(node.querySelector('[data-brne=shortcut][data-id=minimise] [data-brne=control-error]')?.textContent).toContain('does not parse')
    expect(node.querySelector('[data-brne=shortcut][data-id=front] [data-brne=control-error]')).toBe(null)
  })
})
