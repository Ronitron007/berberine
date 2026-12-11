/**
 * The window check of the unit `wm.shortcuts` (spec `window_manager.shortcuts`). tools/smoke-desktop.mjs runs it with
 * DSH_SMOKE_KEYS=1 and gives it its helpers in `h`.
 * - At the start, both default keys are registered, unless macOS refused one.
 * - Three windows: sample shown, smoke-tile-8 hidden by Hide of main, and smoke-tile-9 minimised. A hook runs the
 *   function of the key of Minimise all: sample becomes a chip with minimised true in its record, smoke-tile-8 stays
 *   hidden with minimised false, and smoke-tile-9 stays a chip.
 * - After a click on the chip of sample, sample takes the layer normal, and a second app
 *   (tools/fixtures/shortcut-holder.mjs) shows a window over it. The front app must not be berberine. The second app can
 *   not always take the front (spike of wm.shortcuts). The hook runs Bring all to front: the macOS window list has sample
 *   above the window of the second app, and the front app does not change. The check finds each window by its window
 *   number, the CGWindowID of getMediaSourceId(). When a window is not on the screen, the note gives it from the full
 *   window list. The macOS window list orders only the windows of the current Space. Thus this part stops with a note
 *   when the current Space is not a desktop Space, or when the second app changes the Space.
 * - After each chip opens, the check waits until the chip page loaded and the chip size is stable. A destroy of a chip
 *   over the inspector while the chip changes its size can crash Electron main.
 * - With more than one display, the check reads the Space of the active display only.
 * - The section Shortcuts of the Settings tab shows the note about a key that another app also uses. Change makes
 *   isSuspended() true, and Escape, a close of the panel, and a blur of the panel that only Electron main sees each end
 *   the recording. A recorded ⌃⌥⌘K moves Minimise all to K in the file, and ⌥⇧K gives needs-modifier in the row. Turn
 *   off unregisters the key, and Reset registers ⌃⌥⌘M again with no field minimise in the file. An end of the renderer
 *   of the panel during a recording ends it too, and the panel loads its page again.
 * - It saves shortcuts.png in $TMPDIR/berberine-shortcuts/. At the end, sample gets its layer back.
 */
import { execFile, spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const SHOTS = join(tmpdir(), 'berberine-shortcuts')
const ESCAPE = { key: 'Escape', code: 'Escape', keyCode: 27, modifiers: 0 }
const CLASH_NOTE = 'If another app uses the same key, both react.'
/** The test widgets: smoke-tile-8 is hidden, and smoke-tile-9 is minimised. */
const TILES = [8, 9]
const SLUGS = ['sample', 'smoke-tile-8', 'smoke-tile-9']

/** Read the section Shortcuts of the Settings tab. */
const SECTION_READ = `JSON.stringify((() => {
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

/** The chip of `slug` in Electron main: null with no chip, else if its page loads, if it shows, and its bounds. */
const chipRead = (slug) => `function () {
  for (const entry of this.bars.bars.values()) {
    if (entry.slug !== ${JSON.stringify(slug)} || entry.chip === undefined || entry.chip.window.isDestroyed()) continue
    const chip = entry.chip.window
    return { loading: chip.webContents.isLoading(), visible: chip.isVisible(), bounds: chip.getBounds() }
  }
  return null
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
    recordingEnds: () => h.pollUntil(mainState, (value) => value?.suspended === false && value.recording === null, soon(), 100),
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
    press: async (state, { key, code, keyCode, modifiers }) => {
      const session = await h.cdpSession(state.target.webSocketDebuggerUrl, deadline)
      try {
        for (const type of ['keyDown', 'keyUp']) {
          await h.cdpCall(session, 'Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers })
        }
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

/**
 * The front app, and the place of each window of `numbers` in the on-screen window list of macOS, front first, or -1
 * when it is not on the screen. `known` gives each of these windows from the full list, also when it is off the
 * screen, for the note of a failure. `space` is the current Space of the active display, and `spaceType` is its type:
 * 0 for a desktop Space, 4 for a full-screen Space. It reads CGWindowListCopyWindowInfo and the SkyLight calls
 * CGSGetActiveSpace and CGSSpaceGetType with JXA.
 */
async function macWindows(numbers) {
  const script = `const numbers = ${JSON.stringify(numbers)}; ObjC.import('AppKit'); ObjC.import('CoreGraphics');
ObjC.bindFunction('CGSMainConnectionID', ['int', []]);
ObjC.bindFunction('CGSGetActiveSpace', ['unsigned long long', ['int']]);
ObjC.bindFunction('CGSSpaceGetType', ['int', ['int', 'unsigned long long']]);
const connection = $.CGSMainConnectionID();
const space = Number($.CGSGetActiveSpace(connection));
const read = (option) => ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(option, 0))) ?? [];
const front = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
const onScreen = read($.kCGWindowListOptionOnScreenOnly).map((w) => w.kCGWindowNumber);
const known = read($.kCGWindowListOptionAll).filter((w) => numbers.includes(w.kCGWindowNumber))
  .map((w) => ({ number: w.kCGWindowNumber, pid: w.kCGWindowOwnerPID, layer: w.kCGWindowLayer,
    onScreen: w.kCGWindowIsOnscreen === true, bounds: w.kCGWindowBounds }));
JSON.stringify({ front, space, spaceType: $.CGSSpaceGetType(connection, space), places: numbers.map((n) => onScreen.indexOf(n)), known })`
  const output = await new Promise((resolve, reject) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', script], { timeout: 10_000 }, (error, stdout) => { if (error) reject(error); else resolve(stdout) })
  })
  return JSON.parse(String(output))
}

/** Start the second app of tools/fixtures/shortcut-holder.mjs at `place`. Gives its process and its ready line. */
async function startHolder(k, place) {
  const electron = createRequire(join(k.h.root, 'apps', 'desktop', 'package.json'))('electron')
  const env = { ...process.env, BERBERINE_SMOKE_HOLDER: JSON.stringify(place) }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [join(k.h.root, 'tools', 'fixtures', 'shortcut-holder.mjs')], { env, stdio: ['ignore', 'pipe', 'ignore'] })
  const ready = await new Promise((resolve) => {
    let text = ''
    const timer = setTimeout(() => { resolve({ ready: false, error: 'no ready line' }) }, Math.max(1, Math.min(k.deadline - Date.now(), 30_000)))
    child.stdout.on('data', (chunk) => {
      text += String(chunk)
      const line = text.split('\n').find((item) => item.startsWith('{'))
      if (line === undefined) return
      clearTimeout(timer)
      try { resolve(JSON.parse(line)) } catch { resolve({ ready: false, error: line }) }
    })
    child.once('exit', (code) => { clearTimeout(timer); resolve({ ready: false, error: `exit ${String(code)}` }) })
  })
  return { process: child, ready }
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
  // smoke-tile-8: Hide of main (main_widget.window_state). smoke-tile-9: Minimise of its pill.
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
  await k.h.withWidgetWindows(k.deadline, `function () { this.minimiseChosen('sample', false); this.toggle('sample', 'layer'); return true }`)
  state.layerChanged = true
  const back = await k.windows(k.soon(), (w) => w.sample?.visible === true && w.sample.host === false && w.sample.layer === 'normal')
  if (!back.ok) return `keys: the chip of sample did not open, or sample did not take the layer normal: ${JSON.stringify(back.value)}`
  return checkFront(k, state, back.value)
}

/** Bring all to front puts sample above the window of another app, and the front app does not change. */
async function checkFront(k, state, back) {
  const bounds = back.windows.sample.bounds
  const sampleId = back.windows.sample.windowId
  const start = await macWindows([sampleId])
  k.h.note(`keys space=${String(start.space)} type=${String(start.spaceType)}`)
  if (start.spaceType !== 0) {
    return `keys: the current Space ${String(start.space)} has the type ${String(start.spaceType)}, not 0 (a desktop Space). The macOS window list `
      + 'orders only the windows of the current Space. Go to a desktop Space and run the check again.'
  }
  state.holder = await startHolder(k, { ...bounds })
  k.h.note(`keys holder=${JSON.stringify(state.holder.ready)}`)
  if (state.holder.ready.ready !== true) return `keys: the second app did not start: ${JSON.stringify(state.holder.ready)}`
  const holder = state.holder.ready
  if (!Number.isInteger(holder.windowId) || !Number.isInteger(sampleId)) return `keys: no window number: ${JSON.stringify({ holder, sample: sampleId })}`
  await delay(1000)
  const read = async () => {
    const list = await macWindows([holder.windowId, sampleId])
    return { front: list.front, space: list.space, cover: list.places[0], sample: list.places[1], known: list.known }
  }
  const first = await read()
  k.h.note(`keys before front=${JSON.stringify({ ...first, main: back.pid, holder: holder.pid })}`)
  if (first.space !== start.space) return `keys: the second app changed the Space from ${String(start.space)} to ${String(first.space)}`
  // The test needs the window of another app over sample, and a front app that is not berberine.
  if (first.front === back.pid || first.cover < 0 || first.sample < 0 || first.cover > first.sample) {
    return `keys: the window of the second app is not over sample, or berberine is the front app: ${JSON.stringify({ ...first, main: back.pid })}`
  }
  await k.shortcuts(`function () { this.trigger('front'); return true }`)
  await delay(800)
  const after = await read()
  k.h.note(`keys after front=${JSON.stringify(after)}`)
  if (after.space !== start.space) return `keys: Bring all to front changed the Space from ${String(start.space)} to ${String(after.space)}`
  if (after.front !== first.front) return `keys: Bring all to front changed the front app from ${String(first.front)} to ${String(after.front)}`
  if (after.sample < 0 || after.cover < 0 || after.sample > after.cover) return `keys: Bring all to front did not put sample over the window of the second app: ${JSON.stringify(after)}`
  const stay = await k.windows(k.soon(), () => true)
  const w = stay.value?.windows ?? {}
  if (w['smoke-tile-8']?.visible !== false || w['smoke-tile-9']?.visible !== false || w['smoke-tile-9']?.minimised !== true) {
    return `keys: Bring all to front showed a hidden window or opened a chip: ${JSON.stringify(w)}`
  }
  return undefined
}

/** Open the panel on the Settings tab and read the section Shortcuts. */
async function openSection(k, state) {
  state.hideOnBlur = await k.h.holdPanelOpen(k.soon())
  await k.h.withMenuBar(k.deadline, 'function () { this.open(); return true }')
  const until = k.soon()
  while (state.target === undefined && Date.now() < until) {
    const response = await fetch(`http://127.0.0.1:${String(k.h.rendererPort)}/json/list`, { signal: AbortSignal.timeout(2000) }).catch(() => undefined) // ignore-error: a list that does not answer is read again
    const targets = response === undefined ? [] : await response.json()
    state.target = targets.find((item) => item?.type === 'page' && item.url === k.h.mainPageUrl && typeof item.webSocketDebuggerUrl === 'string')
    if (state.target === undefined) await delay(250)
  }
  if (state.target === undefined) return `keys: no page at ${k.h.mainPageUrl}`
  await k.h.pressMainTab(state.target, 2, k.deadline)
  const first = await k.page(state, (v) => v.active === 'Settings' && v.rows?.length === 2)
  k.h.note(`keys section=${JSON.stringify(first.value)}`)
  if (!first.ok) return `keys: the Settings tab has no section Shortcuts with two rows: ${JSON.stringify(first.value)}`
  const keys = first.value.rows.map((item) => `${item.id}=${item.accelerator}:${item.status}`).join(' ')
  if (keys !== 'front=Control+Alt+Command+B:on minimise=Control+Alt+Command+M:on') return `keys: the rows do not show the default keys as on: ${keys}`
  if (first.value.clash !== CLASH_NOTE) return `keys: the section has no note about a key that another app also uses: ${JSON.stringify(first.value.clash)}`
  return undefined
}

/** Click Change in the row of Minimise all. Gives the poll of the recording. */
async function change(k, state) {
  const done = (await k.page(state, () => true)).value.done
  await k.h.clickMain(state.target, '[data-brne=shortcut][data-id=minimise] [data-brne=shortcut-change]', k.deadline)
  return k.page(state, (v) => v.done > done && v.recording === 'minimise')
}

/** Escape, a close of the panel, and a blur of the panel that only Electron main sees each end a recording. */
async function checkRecordingEnds(k, state) {
  let recording = await change(k, state)
  if (!recording.ok) return `keys: Change did not start a recording: ${JSON.stringify(recording.value)}`
  if (await k.suspended() !== true) return 'keys: a recording did not suspend the shortcuts'
  await k.press(state, ESCAPE)
  const escaped = await k.page(state, (v) => v.done > recording.value.done && v.busy === 'false' && v.recording === '')
  if (!escaped.ok || await k.suspended() !== false) return `keys: Escape did not end the recording: ${JSON.stringify(escaped.value)}`

  recording = await change(k, state)
  if (!recording.ok) return `keys: Change before the close of the panel did not start a recording: ${JSON.stringify(recording.value)}`
  await k.h.withMenuBar(k.deadline, 'function () { this.menubar.hideWindow(); return true }')
  const closed = await k.recordingEnds()
  k.h.note(`keys after panel close=${JSON.stringify(closed.value)}`)
  if (!closed.ok) return `keys: the close of the panel did not end the recording: ${JSON.stringify(closed.value)}`
  await k.h.withMenuBar(k.deadline, 'function () { this.open(); return true }')
  const reopened = await k.page(state, (v) => v.active === 'Settings' && v.busy === 'false' && v.recording === '')
  if (!reopened.ok) return `keys: after the close of the panel, the page still records: ${JSON.stringify(reopened.value)}`

  // The page gets no blur event, so only the handler of browser-window-blur in main.ts can end the recording of Electron main.
  recording = await change(k, state)
  if (!recording.ok) return `keys: Change before the blur of the panel did not start a recording: ${JSON.stringify(recording.value)}`
  await k.h.withMenuBar(k.deadline, "function () { this.panel.emit('blur', { preventDefault () {} }); return true }")
  const blurred = await k.recordingEnds()
  k.h.note(`keys after panel blur=${JSON.stringify(blurred.value)}`)
  if (!blurred.ok) return `keys: a blur of the panel did not end the recording of Electron main: ${JSON.stringify(blurred.value)}`
  await k.press(state, ESCAPE)
  // A refresh of the page can end its recording first, with no call. So the check waits only for the end.
  const settled = await k.page(state, (v) => v.busy === 'false' && v.recording === '')
  if (!settled.ok) return `keys: after the blur of the panel, Escape did not end the recording of the page: ${JSON.stringify(settled.value)}`
  return undefined
}

/** A recorded ⌃⌥⌘K, then ⌥⇧K, Turn off, and Reset. */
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

/** An end of the renderer of the panel ends a recording: the page can send nothing, so Electron main ends it itself. */
async function checkRendererEnd(k, state) {
  const recording = await change(k, state)
  if (!recording.ok) return `keys: Change before the end of the renderer did not start a recording: ${JSON.stringify(recording.value)}`
  await k.h.withMenuBar(k.deadline, 'function () { this.panel.webContents.forcefullyCrashRenderer(); return true }')
  const ended = await k.recordingEnds()
  k.h.note(`keys after renderer end=${JSON.stringify(ended.value)}`)
  if (!ended.ok) return `keys: the end of the renderer of the panel did not end the recording: ${JSON.stringify(ended.value)}`
  // The panel loads its page again (berberine-menu-bar.ts). Wait for it, so a later check finds the page.
  const loaded = await k.h.pollUntil(() => k.h.withMenuBar(k.deadline, 'function () { const c = this.panel.webContents; return !c.isCrashed() && !c.isLoading() }'), (value) => value === true, k.soon(), 250)
  return loaded.ok ? undefined : 'keys: the panel did not load its page again after the end of its renderer'
}

/** Put back what the check changed: the second app, the layer of sample, the panel, and the test widgets. */
async function cleanUp(k, state) {
  state.holder?.process.kill()
  const log = (step) => (error) => { k.h.note(`keys clean-up ${step} failed: ${error instanceof Error ? error.message : String(error)}`) }
  // A later check, such as DSH_SMOKE_MAIN, needs sample on its default layer.
  if (state.layerChanged) await k.h.withWidgetWindows(k.deadline, "function () { this.toggle('sample', 'layer'); return true }").catch(log('layer'))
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
    return await checkMinimiseAll(k, bundles, state) ?? await openSection(k, state) ?? await checkRecordingEnds(k, state)
      ?? await checkChanges(k, state) ?? await checkRendererEnd(k, state)
  } finally {
    await cleanUp(k, state)
  }
}
