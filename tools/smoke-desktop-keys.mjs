/**
 * The window check of the unit `wm.shortcuts` (spec `window_manager.shortcuts`). tools/smoke-desktop.mjs runs it with
 * DSH_SMOKE_KEYS=1 and gives it its helpers in `h`.
 * - At the start, both default keys are registered, unless macOS refused one.
 * - Three windows: sample shown, smoke-tile-8 hidden by Hide of main, and smoke-tile-9 minimised. A hook runs the
 *   function of the key of Minimise all: sample becomes a dock item with minimised true in its record, smoke-tile-8
 *   stays hidden with minimised false, and smoke-tile-9 stays a dock item (dock.window).
 * - After an open of the dock item of sample, sample takes the layer normal, and a second app
 *   (tools/fixtures/shortcut-holder.mjs) shows a window over it. The front app must not be berberine. The hook runs
 *   Bring all to front: the macOS window list has sample above the window of the second app, and the front app is still
 *   not berberine, nor a process under it. sample got no focus event during the step, so berberine was never the front
 *   app. Another app, such as an editor of the operator, can take the front at any time. tools/smoke-desktop-keys-front.mjs gives the rule. The macOS window list orders only the windows of the
 *   current Space. Thus this part stops with a note when the current Space is not a desktop Space. When the Space
 *   changes during this part, the part runs one more time with a new second app, and then gives the change as the
 *   reason.
 * - After each Minimise, the check waits until the dock page loaded and the dock size is stable. A destroy of a window
 *   over the inspector while the window changes its size can crash Electron main.
 * - With more than one display, the check reads the Space of the active display only.
 * - tools/smoke-desktop-keys-settings.mjs runs the steps of the section Shortcuts, with the panel shown with no key
 *   focus. The section shows the note about a key that another app also uses. Change makes
 *   isSuspended() true, and Escape, a close of the panel, and a blur of the panel that only Electron main sees each end
 *   the recording. A recorded ⌃⌥⌘K moves Minimise all to K in the file, and ⌥⇧K gives needs-modifier in the row. Turn
 *   off unregisters the key, and Reset registers ⌃⌥⌘M again with no field minimise in the file. An end of the renderer
 *   of the panel during a recording ends it too, and the panel loads its page again.
 * - It saves shortcuts.png in $TMPDIR/berberine-shortcuts/. At the end, sample gets its layer back.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { berberinePids, frontRule, macWindows, startHolder, stopHolder } from './smoke-desktop-keys-front.mjs'
import { checkSettings, SECTION_READ } from './smoke-desktop-keys-settings.mjs'

/** The test widgets: smoke-tile-8 is hidden, and smoke-tile-9 is minimised. */
const TILES = [8, 9]
const SLUGS = ['sample', 'smoke-tile-8', 'smoke-tile-9']

/** The state of each test window in Electron main: shown, minimised, visible, bounds, layer, and the record of the Host. */
const WINDOWS_READ = `function () {
  const out = {}
  for (const slug of ${JSON.stringify(SLUGS)}) {
    const entry = this.windows.get(slug)
    out[slug] = entry === undefined || entry.window.isDestroyed() ? null : {
      shown: entry.shown, minimised: this.data.get(slug)?.minimised === true, host: this.host.get(slug)?.minimised === true,
      visible: entry.window.isVisible(), bounds: entry.window.getBounds(), layer: this.data.get(slug)?.layer ?? null,
      windowId: Number(entry.window.getMediaSourceId().split(':')[1]),
    }
  }
  return { pid: process.pid, windows: out }
}`

/**
 * The minimised form of `slug` in Electron main, its item in the dock (dock.window): null with no item, else if the dock
 * page loads, if the dock shows, and its bounds.
 */
const chipRead = (slug) => `function () {
  const dock = this.dock.window
  if (dock === undefined || dock.isDestroyed() || !this.dock.items.some((item) => item.slug === ${JSON.stringify(slug)})) return null
  return { loading: dock.webContents.isLoading(), visible: dock.isVisible(), bounds: dock.getBounds() }
}`

/**
 * Watch the focus of sample in Electron main. With `on`, a listener counts each `focus` event of the window. Else the
 * listener goes, and the call gives its count, or null with no listener. Bring all to front must not focus a window, so
 * a count above 0 means that berberine was the front app, also when another app took the front again before the read.
 */
const focusWatch = (on) => `function () {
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

/** The helpers of one run, bound to its deadline. */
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
    // The chip page loaded, the chip shows, and its bounds did not change in 3 reads.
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
    // Press a key, then run `during` while the key session is still open, and give its result.
    press: async (state, { key, code, keyCode, modifiers }, during = async () => undefined) => {
      const session = await h.cdpSession(state.target.webSocketDebuggerUrl, deadline)
      try {
        // The panel shows with no key focus (smoke-desktop-keys-settings.mjs). A key needs focus in the page, so the page
        // gets the focus emulation of the DevTools protocol, as in tools/ui-sdk-parts.mjs. The emulation ends with the
        // session, and the page then gets a blur, which cancels a recording. Thus a step that must see the effect of its
        // key, and not of that blur, reads the page in `during`.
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

/** Both default keys must be registered at the start. */
async function checkStart(k) {
  const start = await k.shortcuts(`function () {
    return { front: this.shortcut.isRegistered('Control+Alt+Command+B'), minimise: this.shortcut.isRegistered('Control+Alt+Command+M'),
      suspended: this.shortcut.isSuspended(), rows: this.state().rows.map((row) => row.id + ':' + row.status) }
  }`)
  k.h.note(`keys start=${JSON.stringify(start)}`)
  // A key that another app also uses still registers (window_manager.shortcuts.keys). Only a key that macOS refuses is off.
  if (start?.rows?.some((row) => row.endsWith(':refused'))) return `keys: macOS refused a default key, so the check can not run: ${JSON.stringify(start)}`
  if (start?.front !== true || start.minimise !== true || start.suspended !== false) return `keys: the default keys are not registered at the start: ${JSON.stringify(start)}`
  return undefined
}

/** Minimise all acts only on each shown window that is not minimised. Then sample opens on the layer normal. */
async function checkMinimiseAll(k, bundles, state) {
  for (const bundle of bundles) {
    const installed = await k.h.installBundle(bundle.folder, k.deadline)
    if (installed?.application !== 'applied') return `keys: the bundle ${bundle.name} did not apply: ${JSON.stringify(installed)}`
    state.installed.push(bundle.name)
  }
  const opened = await k.windows(k.soon(30_000), (w) => SLUGS.every((slug) => w[slug]?.visible === true))
  if (!opened.ok) return `keys: the three windows do not show: ${JSON.stringify(opened.value)}`
  // smoke-tile-8: Hide of main (main_widget.window_state). smoke-tile-9: Minimise of its header.
  await k.h.withWidgetWindows(k.deadline, `function () { this.closeChosen('smoke-tile-8'); this.minimiseChosen('smoke-tile-9', true); return true }`)
  const set = await k.windows(k.soon(), (w) => w['smoke-tile-8']?.visible === false && w['smoke-tile-9']?.host === true)
  if (!set.ok) return `keys: smoke-tile-8 did not hide, or smoke-tile-9 did not become a chip: ${JSON.stringify(set.value)}`
  // A destroy of a chip over the inspector while the chip changes its size can crash Electron main. Thus each chip settles
  // before a step or a clean-up can close it.
  const tile = await k.chipSettled('smoke-tile-9')
  if (!tile.ok) return `keys: the chip of smoke-tile-9 did not load, or its size did not settle: ${JSON.stringify(tile.value)}`
  await k.shortcuts(`function () { this.trigger('minimise'); return true }`)
  const minimised = await k.windows(k.soon(), (w) => w.sample?.host === true && w.sample.visible === false)
  k.h.note(`keys after Minimise all=${JSON.stringify(minimised.value)}`)
  if (!minimised.ok) return `keys: Minimise all did not make sample a chip with minimised true in its record: ${JSON.stringify(minimised.value)}`
  const chip = await k.chipSettled('sample')
  k.h.note(`keys chip of sample=${JSON.stringify(chip.value)}`)
  if (!chip.ok) return `keys: the chip of sample did not load, or its size did not settle: ${JSON.stringify(chip.value)}`
  const hidden = minimised.value.windows['smoke-tile-8']
  if (hidden.shown !== false || hidden.minimised !== false || hidden.host !== false || hidden.visible !== false) return `keys: Minimise all changed the hidden window: ${JSON.stringify(hidden)}`
  if (minimised.value.windows['smoke-tile-9'].minimised !== true) return `keys: Minimise all changed the chip of smoke-tile-9: ${JSON.stringify(minimised.value.windows['smoke-tile-9'])}`
  // A click on the chip of sample opens it again. Then sample takes the layer normal, so the window of another app can cover it.
  await k.h.withWidgetWindows(k.deadline, `function () { this.minimiseChosen('sample', false); this.toggleLayer('sample'); return true }`)
  state.layerChanged = true
  const back = await k.windows(k.soon(), (w) => w.sample?.visible === true && w.sample.host === false && w.sample.layer === 'normal')
  if (!back.ok) return `keys: the chip of sample did not open, or sample did not take the layer normal: ${JSON.stringify(back.value)}`
  return checkFront(k, state, back.value)
}

/**
 * Bring all to front puts sample above the window of another app, and berberine does not become the front app. Another
 * app can take the front during the step. When the Space changes during the step, the step runs one more time.
 */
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
  if (w['smoke-tile-8']?.visible !== false || w['smoke-tile-9']?.visible !== false || w['smoke-tile-9']?.minimised !== true) {
    return `keys: Bring all to front showed a hidden window or opened a chip: ${JSON.stringify(w)}`
  }
  return undefined
}

/** One try of the front step, with a new second app. Gives undefined when it passes, else `{ space, reason }`. */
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

/** Put back what the check changed: the second app, the layer of sample, the panel, and the test widgets. */
async function cleanUp(k, state) {
  await stopHolder(state.holder)
  const log = (step) => (error) => { k.h.note(`keys clean-up ${step} failed: ${error instanceof Error ? error.message : String(error)}`) }
  // A later check, such as DSH_SMOKE_MAIN, needs sample on its default layer.
  if (state.layerChanged) await k.h.withWidgetWindows(k.deadline, "function () { this.toggleLayer('sample'); return true }").catch(log('layer'))
  if (state.target !== undefined) {
    const hide = `function () { this.menubar.setOption('hideOnBlur', ${JSON.stringify(state.hideOnBlur ?? null)} ?? undefined); this.menubar.hideWindow(); return true }`
    await k.h.withMenuBar(k.deadline, hide).catch(log('panel'))
  }
  for (const name of state.installed) await k.h.removeBundle(name, k.deadline).catch(log(name))
}

/** The check of DSH_SMOKE_KEYS=1. Gives a failure text, or undefined when each step passes. */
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
