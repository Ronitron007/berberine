import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FIXED, added, askText, at, click, clipboard, copyMessage, goOn, pick, render, settle, shipped, stepOf, stubMain, unmount } from './setup-fixture.mjs'

vi.mock('@berberine/widget-kit', async (original) => ({ ...await original(), useChangeCount: () => 0, usePageVisible: () => true }))

let copies
beforeEach(() => { copies = clipboard() })

const done = (node) => at(node, 'setup-asked')
const note = (node) => at(node, 'setup-copy-note').textContent
const main = (node, name) => at(node, name).dataset.variant === 'default'
const back = (node) => click(at(node, 'setup-back'))

async function ask(stub = stubMain(), id = 'cursor') {
  stub.state.apps.find((item) => item.id === id).open = false
  const view = await added(stub, id)
  await click(goOn(view.node))
  await click(at(view.node, 'setup-widgets-next'))
  expect(stepOf(view.node)).toBe('ask')
  return view
}

async function finish(stub, id) {
  const view = await ask(stub, id)
  await copyMessage(view.node)
  await click(done(view.node))
  expect(stepOf(view.node)).toBe('done')
  return view
}

function copyByHand(node, whole) {
  const text = at(node, 'setup-request-text')
  const range = document.createRange()
  if (whole) range.selectNodeContents(text)
  else { range.setStart(text.firstChild, 0); range.setEnd(text.firstChild, 12) }
  const selection = window.getSelection()
  selection.removeAllRanges()
  selection.addRange(range)
  act(() => { text.dispatchEvent(new Event('copy', { bubbles: true })) })
}

describe('setup_flow.ask: Done waits for the copy', () => {
  it('is off with its reason until Copy, and the main button goes from Copy to Done', async () => {
    const { node } = await ask()
    expect(done(node).disabled).toBe(true)
    expect(note(node)).toBe('Copy the message first.')
    expect(done(node).getAttribute('aria-describedby')).toBe(at(node, 'setup-copy-note').id)
    expect([main(node, 'setup-request-copy'), main(node, 'setup-asked')]).toEqual([true, false])
    await click(done(node))
    expect(stepOf(node)).toBe('ask')

    await copyMessage(node)
    expect(copies).toEqual([askText(node)])
    expect(done(node).disabled).toBe(false)
    expect(note(node)).toBe('Copied. Paste it into a new chat in Cursor.')
    expect([main(node, 'setup-request-copy'), main(node, 'setup-asked')]).toEqual([false, true])
  })

  it('a Copy that fails says how to copy by hand and turns Done on', async () => {
    clipboard(() => Promise.reject(new Error('denied')))
    const { node } = await ask()
    await copyMessage(node)
    expect(note(node)).toBe('Copy did not work. Select the message and press ⌘C.')
    expect(done(node).disabled).toBe(false)
    expect(main(node, 'setup-asked')).toBe(true)
  })

  it('⌘C of the message counts, and ⌘C of a few words does not', async () => {
    const { node } = await ask()
    copyByHand(node, false)
    expect(done(node).disabled).toBe(true)
    copyByHand(node, true)
    expect(done(node).disabled).toBe(false)
    expect(note(node)).toBe('Copied. Paste it into a new chat in Cursor.')
  })

  it('Back and forward again keep the copy, also when the message changed, and then Copy is the main button again', async () => {
    const stub = stubMain()
    stub.state.widgets.push(...shipped())
    const { node } = await ask(stub)
    await copyMessage(node)
    await back(node)
    await click(at(node, 'setup-widgets-next'))
    expect([done(node).disabled, note(node)]).toEqual([false, 'Copied. Paste it into a new chat in Cursor.'])
    await back(node)
    await click(node.querySelector('[data-brne=setup-widget][data-widget=canvas]'))
    await click(at(node, 'setup-widgets-next'))
    expect([done(node).disabled, note(node)]).toEqual([false, 'The message changed. Copy it again.'])
    expect([main(node, 'setup-request-copy'), main(node, 'setup-asked')]).toEqual([true, false])
  })

  it('a second chat app needs its own copy', async () => {
    const stub = stubMain()
    Object.assign(stub.state.apps.find((item) => item.id === 'hermes'), { entry: true, command: FIXED, lastRequestAt: Date.now() })
    const { node } = await ask(stub)
    await copyMessage(node)
    for (const _step of ['widgets', 'connect', 'pick']) await back(node)
    await click(pick(node, 'hermes'))
    await click(goOn(node))
    await click(at(node, 'setup-widgets-next'))
    expect([done(node).disabled, note(node)]).toEqual([true, 'Copy the message first.'])
  })
})

describe('setup_flow.done: the end of the guide', () => {
  it('Back goes to the message, and after it neither the close nor Skip setup writes over the record', async () => {
    const stub = stubMain()
    const { node, sent, close } = await finish(stub)
    await back(node)
    expect(stepOf(node)).toBe('ask')
    expect(done(node).disabled).toBe(false)
    window.dispatchEvent(new Event('pagehide'))
    expect(sent).toEqual([])
    await click(at(node, 'setup-skip'))
    expect(close).toHaveBeenCalledTimes(1)
    expect(stub.writes()).toEqual([{ status: 'done', step: 'done' }])
  })

  it('writes done again after a failed write, at the next Done and at Skip setup', async () => {
    const stub = stubMain()
    stub.state.fail.add('finishFirstRun')
    const { node, close } = await finish(stub)
    expect(node.textContent).toContain('the host did not answer')
    await back(node)
    await click(at(node, 'setup-skip'))
    expect(close).not.toHaveBeenCalled()
    stub.state.fail.delete('finishFirstRun')
    await click(done(node))
    expect(node.textContent).not.toContain('the host did not answer')
    await back(node)
    await click(at(node, 'setup-skip'))
    expect(close).toHaveBeenCalledTimes(1)
    expect(stub.writes()).toEqual(Array.from({ length: 3 }, () => ({ status: 'done', step: 'done' })))
  })

  it.each(['setup-finish', 'setup-skip'])('%s waits for the write of done, and stays with the reason when it fails', async (button) => {
    const stub = stubMain()
    let answer = () => {}
    stub.state.hold.set('finishFirstRun', new Promise((resolve) => { answer = resolve }))
    stub.state.fail.add('finishFirstRun')
    const { node, close } = await finish(stub)
    if (button === 'setup-skip') await back(node)
    await click(at(node, button))
    expect(close).not.toHaveBeenCalled()
    answer()
    await settle()
    expect(close).not.toHaveBeenCalled()
    expect(node.textContent).toContain('the host did not answer')
    stub.state.fail.delete('finishFirstRun')
    await click(at(node, button))
    expect(close).toHaveBeenCalledTimes(1)
    expect(stub.writes()).toEqual(Array.from({ length: 2 }, () => ({ status: 'done', step: 'done' })))
  })

  it('a copy of a changed message on the last screen counts on the step before it', async () => {
    const stub = stubMain()
    stub.state.widgets.push(...shipped())
    const { node } = await finish(stub)
    await back(node)
    await back(node)
    await click(node.querySelector('[data-brne=setup-widget][data-widget=canvas]'))
    await click(at(node, 'setup-widgets-next'))
    expect(note(node)).toBe('The message changed. Copy it again.')
    await click(done(node))
    await click(at(node, 'setup-copy-again'))
    await back(node)
    expect(note(node)).toBe('Copied. Paste it into a new chat in Cursor.')
  })

  it('says what is left until berberine hears from the app, and then You are set', async () => {
    const stub = stubMain()
    const { node, frame } = await finish(stub)
    expect(node.querySelector('.brnes-title').textContent).toBe('One step left')
    expect(at(node, 'setup-left').textContent).toBe('berberine has not heard from Cursor yet. Send the message in a new chat.')
    stub.state.apps.find((item) => item.id === 'cursor').lastRequestAt = Date.now() + 1
    await vi.waitFor(() => { expect(node.querySelector('.brnes-title').textContent).toBe('You are set') }, { timeout: 3_000 })
    expect(at(node, 'setup-left')).toBeNull()
    await frame()
    expect(stepOf(node)).toBe('done')
  })

  it('copies the same message again, and says so when it can not', async () => {
    const { node } = await finish()
    expect(at(node, 'setup-copy-again').textContent).toBe('Copy the message again')
    await click(at(node, 'setup-copy-again'))
    expect(copies).toHaveLength(2)
    expect(copies[1]).toBe(copies[0])
    expect(at(node, 'setup-copy-again').textContent).toBe('Copied')
    expect(at(node, 'setup-open-error')).toBeNull()
    clipboard(() => Promise.reject(new Error('denied')))
    await click(at(node, 'setup-copy-again'))
    expect(at(node, 'setup-open-error').textContent).toBe('Copy did not work. Go back, select the message, and press ⌘C.')
  })
})

describe('setup_flow.done: the line about the switcher', () => {
  const row = (more) => ({ id: 'switcher', name: 'Switch widgets', accelerator: 'Control+Alt+Right', keys: ['⌃', '⌥', '→'], status: 'on', isDefault: true, ...more })
  const shortcuts = (rows) => ({ ok: true, available: true, rows, recording: null, file: '/f' })
  const line = async (answer) => {
    const stub = stubMain()
    stub.state.shortcuts = answer
    const { node } = await finish(stub)
    return at(node, 'setup-switcher')
  }

  it('shows the keys of the user as key caps', async () => {
    const shown = await line(shortcuts([row({ accelerator: 'Control+Command+Right', keys: ['⌃', '⌘', '→'], isDefault: false })]))
    expect([...shown.querySelectorAll('kbd')].map((key) => key.textContent)).toEqual(['⌃', '⌘', '→'])
    expect(shown.textContent).toBe('To switch widgets, hold ⌃⌘, press →, and let go.')
  })

  it.each([
    ['is off', shortcuts([row({ accelerator: null, keys: [], status: 'off', isDefault: false })])],
    ['is refused by macOS', shortcuts([row({ status: 'refused' })])],
    ['needs macOS', { ok: true, available: false, reason: 'platform' }],
    ['can not be read', { ok: false, code: 'unavailable', message: 'no Electron main' }],
  ])('is not there when the shortcut %s', async (_what, answer) => {
    expect(await line(answer)).toBeNull()
  })

  it('does not ask for the keys before the last step', async () => {
    const stub = stubMain()
    await render(stub)
    expect(stub.state.calls.some((call) => call.name === 'settings')).toBe(false)
    unmount()
  })
})
