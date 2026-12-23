import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { berberinePids, frontRule, macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'
import { checkSettings, SECTION_READ } from './smoke-desktop-keys-settings.mjs'

const TILES = [9]
const SLUGS = ['sample', 'smoke-tile-9']

const WINDOWS_READ = `function () {
  const out = {}
  for (const slug of ${JSON.stringify(SLUGS)}) {
    const entry = this.windows.get(slug)
    out[slug] = entry === undefined || entry.window.isDestroyed() ? null : {
      minimised: this.data.get(slug)?.minimised === true, host: this.host.get(slug)?.minimised === true,
      visible: entry.window.isVisible(), bounds: entry.window.getBounds(), layer: this.data.get(slug)?.layer ?? null,
      windowId: Number(entry.window.getMediaSourceId().split(':')[1]),
    }
  }
  return { pid: process.pid, windows: out }
}`

const chipRead = (slug) => `function () {
  const dock = this.dock.window
  if (dock === undefined || dock.isDestroyed() || !this.dock.items.some((item) => item.slug === ${JSON.stringify(slug)})) return null
  return { loading: dock.webContents.isLoading(), visible: dock.isVisible(), bounds: dock.getBounds() }
}`

export const focusWatch = (on) => `function () {
  const window = this.windows.get('sample')?.window
  if (window === undefined || window.isDestroyed()) return null
  const old = window.listeners('focus').find((listener) => listener.keysFocus !== undefined)
  if (old !== undefined) window.off('focus', old)
  if (!${String(on)}) return old?.keysFocus ?? null
  const listener = () => { listener.keysFocus += 1 }
  listener.keysFocus = 0
  window.on('focus', listener)
  return 0
}`

function keysRun(h) {
  const { deadline } = h
  const soon = (ms = 15_000) => Math.min(deadline, Date.now() + ms)
  const shortcuts = (declaration) => h.withMainInstance('DesktopShortcuts', 'answer', deadline, declaration)
  const page = (state, accept) => h.pollPage(state.target, SECTION_READ, soon(), accept)
  const mainState = () => shortcuts('function () { return { suspended: this.shortcut.isSuspended(), recording: this.recording?.id ?? null } }')
  return {
    h, deadline, soon, shortcuts, page,
    registered: (accelerator) => shortcuts(`function () { return this.shortcut.isRegistered(${JSON.stringify(accelerator)}) }`),
    suspended: () => shortcuts('function () { return this.shortcut.isSuspended() }'),
    recordingEnds: (ms) => h.pollUntil(mainState, (value) => value?.suspended === false && value.recording === null, soon(ms), 100),
    windows: (until, accept) => h.pollUntil(() => h.withWidgetWindows(deadline, WINDOWS_READ), (value) => accept(value.windows), until, 150),
    chipSettled: (slug) => {
      let last
      let same = 0
      return h.pollUntil(() => h.withWidgetWindows(deadline, chipRead(slug)), (chip) => {
        const bounds = JSON.stringify(chip?.bounds ?? null)
        same = bounds === last ? same + 1 : 0
        last = bounds
        return chip?.loading === false && chip.visible === true && same >= 2
      }, soon(), 200)
    },
    press: async (state, { key, code, keyCode, modifiers }, during = async () => undefined) => {
      const session = await h.cdpSession(state.target.webSocketDebuggerUrl, deadline)
      try {
        await h.cdpCall(session, 'Emulation.setFocusEmulationEnabled', { enabled: true })
        for (const type of ['keyDown', 'keyUp']) {
          await h.cdpCall(session, 'Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers })
        }
        return await during()
      } finally {
        session.close()
      }
    },
    file: () => {
      try {
        return JSON.parse(readFileSync(join(h.home, 'berberine', 'shortcuts.json'), 'utf8'))
      } catch (error) {
        return { unreadable: error instanceof Error ? error.message : String(error) }
      }
    },
  }
}

async function checkStart(k) {
  const start = await k.shortcuts(`function () {
    return { front: this.shortcut.isRegistered('Control+Alt+Command+B'), minimise: this.shortcut.isRegistered('Control+Alt+Command+M'),
      suspended: this.shortcut.isSuspended(), rows: this.state().rows.map((row) => row.id + ':' + row.status) }
  }`)
  k.h.note(`keys start=${JSON.stringify(start)}`)
  if (start?.rows?.some((row) => row.endsWith(':refused'))) return `keys: macOS refused a default key, so the check can not run: ${JSON.stringify(start)}`
  if (start?.front !== true || start.minimise !== true || start.suspended !== false) return `keys: the default keys are not registered at the start: ${JSON.stringify(start)}`
  return undefined
}

async function checkMinimiseAll(k, bundles, state) {
  for (const bundle of bundles) {
    const installed = await k.h.installBundle(bundle.folder, k.deadline)
    if (installed?.application !== 'applied') return `keys: the bundle ${bundle.name} did not apply: ${JSON.stringify(installed)}`
    state.installed.push(bundle.name)
  }
  const opened = await k.windows(k.soon(30_000), (w) => SLUGS.every((slug) => w[slug]?.visible === true))
  if (!opened.ok) return `keys: the two windows do not show: ${JSON.stringify(opened.value)}`
  await k.h.withWidgetWindows(k.deadline, `function () { this.minimiseChosen('smoke-tile-9', true); return true }`)
  const set = await k.windows(k.soon(), (w) => w['smoke-tile-9']?.visible === false && w['smoke-tile-9'].host === true)
  if (!set.ok) return `keys: smoke-tile-9 did not become a chip: ${JSON.stringify(set.value)}`
  const tile = await k.chipSettled('smoke-tile-9')
  if (!tile.ok) return `keys: the chip of smoke-tile-9 did not load, or its size did not settle: ${JSON.stringify(tile.value)}`
  await k.shortcuts(`function () { this.trigger('minimise'); return true }`)
  const minimised = await k.windows(k.soon(), (w) => w.sample?.host === true && w.sample.visible === false)
  k.h.note(`keys after Minimise all=${JSON.stringify(minimised.value)}`)
  if (!minimised.ok) return `keys: Minimise all did not make sample a chip with minimised true in its record: ${JSON.stringify(minimised.value)}`
  const chip = await k.chipSettled('sample')
  k.h.note(`keys chip of sample=${JSON.stringify(chip.value)}`)
  if (!chip.ok) return `keys: the chip of sample did not load, or its size did not settle: ${JSON.stringify(chip.value)}`
  if (minimised.value.windows['smoke-tile-9'].minimised !== true) return `keys: Minimise all changed the chip of smoke-tile-9: ${JSON.stringify(minimised.value.windows['smoke-tile-9'])}`
  await k.h.withWidgetWindows(k.deadline, `function () { this.minimiseChosen('sample', false); this.toggleLayer('sample'); return true }`)
  state.layerChanged = true
  const back = await k.windows(k.soon(), (w) => w.sample?.visible === true && w.sample.host === false && w.sample.layer === 'normal')
  if (!back.ok) return `keys: the chip of sample did not open, or sample did not take the layer normal: ${JSON.stringify(back.value)}`
  return checkFront(k, state, back.value)
}

async function checkFront(k, state, back) {
  let tried = await frontTry(k, state, back)
  const changed = tried?.space === true ? tried.reason : undefined
  if (changed !== undefined) {
    k.h.note(`keys front step again: ${changed}`)
    tried = await frontTry(k, state, back)
  }
  if (tried?.space === true) return `keys: the Space changed in both tries of the front step. ${tried.reason}`
  if (tried !== undefined) return changed === undefined ? tried.reason : `${tried.reason}. The first try stopped: ${changed}`
  const stay = await k.windows(k.soon(), () => true)
  const w = stay.value?.windows ?? {}
  if (w['smoke-tile-9']?.visible !== false || w['smoke-tile-9']?.minimised !== true) {
    return `keys: Bring all to front opened a chip: ${JSON.stringify(w)}`
  }
  return undefined
}

async function frontTry(k, state, back) {
  await stopHolder(state.holder)
  const sampleId = back.windows.sample.windowId
  const start = await macWindows([sampleId])
  k.h.note(`keys space=${String(start.space)} type=${String(start.spaceType)}`)
  if (start.spaceType !== 0) {
    return { space: false, reason: `keys: the current Space ${String(start.space)} has the type ${String(start.spaceType)}, not 0 (a desktop Space). `
      + 'The macOS window list orders only the windows of the current Space. Go to a desktop Space and run the check again.' }
  }
  state.holder = await startHolder(k.h.root, k.deadline, { ...back.windows.sample.bounds })
  const holder = state.holder.ready
  k.h.note(`keys holder=${JSON.stringify(holder)}`)
  if (holder.ready !== true) return { space: false, reason: `keys: the second app did not start: ${JSON.stringify(holder)}` }
  if (!Number.isInteger(holder.windowId) || !Number.isInteger(sampleId)) return { space: false, reason: `keys: no window number: ${JSON.stringify({ holder, sampleId })}` }
  await delay(1000)
  const read = async () => {
    const list = await macWindows([holder.windowId, sampleId])
    return { front: list.front, space: list.space, cover: list.places[0], sample: list.places[1], berberine: await berberinePids(back.pid), known: list.known }
  }
  const shown = (value) => JSON.stringify({ ...value, berberine: value.berberine.length, main: back.pid, holder: holder.pid })
  const before = await read()
  k.h.note(`keys before front=${shown(before)}`)
  const setup = frontRule(before, start.space, before.berberine, 'cover')
  if (setup !== undefined) return { space: setup.space, reason: `keys: before Bring all to front, ${setup.reason}: ${shown(before)}` }
  await k.h.withWidgetWindows(k.deadline, focusWatch(true))
  await k.shortcuts(`function () { this.trigger('front'); return true }`)
  await delay(800)
  const after = { ...(await read()), focus: await k.h.withWidgetWindows(k.deadline, focusWatch(false)) }
  k.h.note(`keys after front=${shown(after)}`)
  const end = frontRule(after, start.space, after.berberine, 'sample')
  if (end !== undefined) return { space: end.space, reason: `keys: after Bring all to front, ${end.reason}: ${shown(after)}` }
  return undefined
}

async function cleanUp(k, state) {
  await stopHolder(state.holder)
  const log = (step) => (error) => { k.h.note(`keys clean-up ${step} failed: ${error instanceof Error ? error.message : String(error)}`) }
  if (state.layerChanged) await k.h.withWidgetWindows(k.deadline, "function () { this.toggleLayer('sample'); return true }").catch(log('layer'))
  if (state.target !== undefined) {
    const hide = `function () { this.menubar.setOption('hideOnBlur', ${JSON.stringify(state.hideOnBlur ?? null)} ?? undefined); this.menubar.hideWindow(); return true }`
    await k.h.withMenuBar(k.deadline, hide).catch(log('panel'))
  }
  for (const name of state.installed) await k.h.removeBundle(name, k.deadline).catch(log(name))
}

export async function checkKeys(h) {
  const k = keysRun(h)
  const started = await checkStart(k)
  if (started !== undefined) return started
  const state = { installed: [], holder: undefined, target: undefined, hideOnBlur: undefined, layerChanged: false }
  try {
    const bundles = await Promise.all(TILES.map((n) => h.writeTileBundle(n)))
    return await checkMinimiseAll(k, bundles, state) ?? await checkSettings(k, state)
  } finally {
    await cleanUp(k, state)
  }
}
