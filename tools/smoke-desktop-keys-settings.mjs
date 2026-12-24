import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const SHOTS = join(tmpdir(), 'berberine-shortcuts')
const ESCAPE = { key: 'Escape', code: 'Escape', keyCode: 27, modifiers: 0 }
const CLASH_NOTE = 'If another app uses the same key, both react.'

export const SECTION_READ = `JSON.stringify((() => {
  const section = document.querySelector('[data-brne=settings-shortcuts]')
  return {
    active: document.querySelector('[data-brne=tab][data-state=active]')?.textContent ?? null,
    done: Number(section?.dataset.done ?? 'NaN'), busy: section?.dataset.busy ?? null, recording: section?.dataset.recording ?? null,
    rows: [...document.querySelectorAll('[data-brne=shortcut]')].map((row) => ({
      id: row.dataset.id, status: row.dataset.status, accelerator: row.dataset.accelerator,
      error: row.querySelector('[data-brne=control-error]')?.textContent ?? null,
    })),
    clash: section?.querySelector('[data-brne=shortcuts-clash-note]')?.textContent ?? null,
  }
})())`

const SHOW_INACTIVE = `async function () {
  const panel = this.panel
  panel.show = () => { panel.showInactive() }
  try { await this.menubar.showWindow() } finally { delete panel.show }
  return true
}`

async function openSection(k, state) {
  state.hideOnBlur = await k.h.holdPanelOpen(k.soon())
  await k.h.withMenuBar(k.deadline, SHOW_INACTIVE)
  const until = k.soon()
  while (state.target === undefined && Date.now() < until) {
    const response = await fetch(`http://127.0.0.1:${String(k.h.rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) }).catch(() => undefined) // ignore-error: a list that does not answer is read again
    const targets = response === undefined ? [] : await response.json()
    state.target = targets.find((item) => item?.type === 'page' && item.url === k.h.mainPageUrl && typeof item.webSocketDebuggerUrl === 'string')
    if (state.target === undefined) await delay(250)
  }
  if (state.target === undefined) return `keys: no page at ${k.h.mainPageUrl}`
  await k.h.pressMainTab(state.target, 'Settings', k.deadline)
  const first = await k.page(state, (v) => v.active === 'Settings' && v.rows?.length === 3)
  k.h.note(`keys section=${JSON.stringify(first.value)}`)
  if (!first.ok) return `keys: the Settings tab has no section Shortcuts with three rows: ${JSON.stringify(first.value)}`
  const keys = first.value.rows.map((item) => `${item.id}=${item.accelerator}:${item.status}`).join(' ')
  if (keys !== 'front=Control+Alt+Command+B:on minimise=Control+Alt+Command+M:on switcher=Control+Alt+Right:on') return `keys: the rows do not show the default keys as on: ${keys}`
  if (first.value.clash !== CLASH_NOTE) return `keys: the section has no note about a key that another app also uses: ${JSON.stringify(first.value.clash)}`
  return undefined
}

async function change(k, state) {
  const done = (await k.page(state, (v) => v.busy === 'false' && v.recording === '')).value.done
  await k.h.clickMain(state.target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]', k.deadline)
  return k.page(state, (v) => v.done > done && v.recording === 'minimise')
}

async function checkRecordingEnds(k, state) {
  let recording = await change(k, state)
  if (!recording.ok) return `keys: Change did not start a recording: ${JSON.stringify(recording.value)}`
  if (await k.suspended() !== true) return 'keys: a recording did not suspend the shortcuts'
  const escaped = await k.press(state, ESCAPE, () => k.page(state, (v) => v.done > recording.value.done && v.busy === 'false' && v.recording === ''))
  if (!escaped.ok || await k.suspended() !== false) return `keys: Escape did not end the recording: ${JSON.stringify(escaped.value)}`

  const closed = await checkClose(k, state)
  if (closed !== undefined) return closed
  await k.h.withMenuBar(k.deadline, SHOW_INACTIVE)
  const reopened = await k.page(state, (v) => v.active === 'Settings' && v.busy === 'false' && v.recording === '')
  if (!reopened.ok) return `keys: after the close of the panel, the page still records: ${JSON.stringify(reopened.value)}`

  recording = await change(k, state)
  if (!recording.ok) return `keys: Change before the blur of the panel did not start a recording: ${JSON.stringify(recording.value)}`
  await k.h.withMenuBar(k.deadline, "function () { this.panel.emit('blur', { preventDefault () {} }); return true }")
  const blurred = await k.recordingEnds()
  k.h.note(`keys after panel blur=${JSON.stringify(blurred.value)}`)
  if (!blurred.ok) return `keys: a blur of the panel did not end the recording of Electron main: ${JSON.stringify(blurred.value)}`
  await k.press(state, ESCAPE)
  const settled = await k.page(state, (v) => v.busy === 'false' && v.recording === '')
  if (!settled.ok) return `keys: after the blur of the panel, Escape did not end the recording of the page: ${JSON.stringify(settled.value)}`
  return undefined
}

async function checkClose(k, state) {
  let last
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await k.h.withMenuBar(k.deadline, 'function () { this.open(); return true }')
    const focused = () => k.h.withMenuBar(k.deadline, 'function () { return this.panel.isFocused() }')
    const keyed = await k.h.pollUntil(focused, (value) => value === true, k.soon(5000), 100)
    const recording = keyed.ok ? await change(k, state) : { ok: false, value: 'the panel did not take the key focus' }
    const before = recording.ok ? await k.shortcuts('function () { return this.recording?.id ?? null }') : null
    const keyedAtClose = before === 'minimise'
      && await k.h.withMenuBar(k.deadline, 'function () { const focused = this.panel.isFocused(); this.menubar.hideWindow(); return focused }')
    if (keyedAtClose) {
      const closed = await k.recordingEnds(5000)
      k.h.note(`keys after panel close=${JSON.stringify(closed.value)}`)
      if (closed.ok) return undefined
      last = `the close of the panel did not end the recording: ${JSON.stringify(closed.value)}`
    } else if (recording.ok) {
      last = `the recording ended, or the panel lost the key focus, before the close: ${JSON.stringify({ before, keyedAtClose })}`
    } else {
      last = `Change before the close of the panel did not start a recording: ${JSON.stringify(recording.value)}`
    }
    k.h.note(`keys close step, try ${String(attempt)}: ${last}`)
    await k.shortcuts('function () { this.panelClosed(); return true }')
    await k.h.withMenuBar(k.deadline, 'function () { this.menubar.hideWindow(); return true }')
  }
  return `keys: ${last}`
}

async function checkChanges(k, state) {
  const row = (value) => value?.rows?.find((item) => item.id === 'minimise')
  let recording = await change(k, state)
  if (!recording.ok) return `keys: the second Change did not start a recording: ${JSON.stringify(recording.value)}`
  await k.press(state, { key: 'k', code: 'KeyK', keyCode: 75, modifiers: 1 | 2 | 4 })
  const moved = await k.page(state, (v) => row(v)?.accelerator === 'Control+Alt+Command+K' && v.busy === 'false')
  const file = k.file()
  k.h.note(`keys after K=${JSON.stringify({ row: row(moved.value), file })}`)
  if (!moved.ok || await k.registered('Control+Alt+Command+K') !== true || await k.registered('Control+Alt+Command+M') !== false) {
    return `keys: a recorded ⌃⌥⌘K did not move Minimise all to K: ${JSON.stringify(moved.value)}`
  }
  if (file.minimise !== 'Control+Alt+Command+K') return `keys: the shortcut file does not have the new key: ${JSON.stringify(file)}`

  recording = await change(k, state)
  if (!recording.ok) return `keys: the third Change did not start a recording: ${JSON.stringify(recording.value)}`
  await k.press(state, { key: 'K', code: 'KeyK', keyCode: 75, modifiers: 1 | 8 })
  const modifier = await k.page(state, (v) => v.busy === 'false' && v.recording === '' && row(v)?.error?.includes('⌘ or ⌃') === true)
  k.h.note(`keys needs modifier=${JSON.stringify(row(modifier.value))}`)
  if (!modifier.ok || row(modifier.value)?.accelerator !== 'Control+Alt+Command+K') return `keys: ⌥⇧K did not give needs-modifier: ${JSON.stringify(modifier.value)}`
  if (await k.suspended() !== false) return 'keys: a refused key left the shortcuts suspended'
  await k.h.shootMain('shortcuts.png', k.deadline, SHOTS)

  let done = (await k.page(state, () => true)).value.done
  await k.h.clickMain(state.target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-off]', k.deadline)
  const off = await k.page(state, (v) => v.done > done && row(v)?.status === 'off')
  if (!off.ok || await k.registered('Control+Alt+Command+K') !== false || k.file().minimise !== null) return `keys: Turn off did not remove the key: ${JSON.stringify({ off: off.value, file: k.file() })}`
  done = off.value.done
  await k.h.clickMain(state.target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-reset]', k.deadline)
  const reset = await k.page(state, (v) => v.done > done && row(v)?.accelerator === 'Control+Alt+Command+M' && row(v)?.status === 'on')
  const resetFile = k.file()
  if (!reset.ok || await k.registered('Control+Alt+Command+M') !== true || 'minimise' in resetFile) return `keys: Reset did not register the default key: ${JSON.stringify({ reset: reset.value, file: resetFile })}`
  return undefined
}

async function checkRendererEnd(k, state) {
  const recording = await change(k, state)
  if (!recording.ok) return `keys: Change before the end of the renderer did not start a recording: ${JSON.stringify(recording.value)}`
  await k.h.withMenuBar(k.deadline, 'function () { this.panel.webContents.forcefullyCrashRenderer(); return true }')
  const ended = await k.recordingEnds()
  k.h.note(`keys after renderer end=${JSON.stringify(ended.value)}`)
  if (!ended.ok) return `keys: the end of the renderer of the panel did not end the recording: ${JSON.stringify(ended.value)}`
  const loaded = await k.h.pollUntil(() => k.h.withMenuBar(k.deadline, 'function () { const c = this.panel.webContents; return !c.isCrashed() && !c.isLoading() }'), (value) => value === true, k.soon(), 250)
  return loaded.ok ? undefined : 'keys: the panel did not load its page again after the end of its renderer'
}

export async function checkSettings(k, state) {
  return await openSection(k, state) ?? await checkRecordingEnds(k, state) ?? await checkChanges(k, state)
    ?? await checkRendererEnd(k, state)
}
