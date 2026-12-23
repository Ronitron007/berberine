/**
 * The macOS helpers and the pass rule of the front step of DSH_SMOKE_KEYS (`window_manager.shortcuts`).
 * tools/smoke-desktop-keys.mjs uses them, and tools/smoke-desktop-keys-front.test.mjs checks the pure rules with no app.
 * - The check finds each window in the macOS window list by its window number, the CGWindowID of getMediaSourceId().
 * - The window list orders only the windows of the current Space, so the rule reports a change of the Space apart.
 * - Another app, such as an editor of the operator, can take the front at any time. Thus the rule requires only that
 *   the front app is not berberine: not Electron main and not a process under it.
 */
import { execFile, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'

/** Run `file` with `args`, and give its standard output. */
function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => { if (error) reject(error); else resolve(String(stdout)) })
  })
}

/**
 * The front app, and the place of each window of `numbers` in the on-screen window list of macOS, front first, or -1
 * when it is not on the screen. `known` gives each of these windows from the full list, also when it is off the
 * screen, for the note of a failure. `space` is the current Space of the active display, and `spaceType` is its type:
 * 0 for a desktop Space, 4 for a full-screen Space. It reads CGWindowListCopyWindowInfo and the SkyLight calls
 * CGSGetActiveSpace and CGSSpaceGetType with JXA.
 */
export async function macWindows(numbers) {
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
  return JSON.parse(await run('osascript', ['-l', 'JavaScript', '-e', script]))
}

/**
 * The process `root` and each process under it, from the lines of `ps -A -o pid=,ppid=`.
 * @param root - the process id of Electron main of berberine.
 * @param text - the output of ps: one process id and its parent id on each line.
 * @returns the ids of berberine: Electron main and each helper, renderer, and host under it.
 */
export function processTree(root, text) {
  const children = new Map()
  for (const line of text.split('\n')) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number)
    if (!Number.isInteger(pid) || !Number.isInteger(ppid)) continue
    children.set(ppid, [...(children.get(ppid) ?? []), pid])
  }
  const tree = [root]
  for (let i = 0; i < tree.length; i += 1) for (const pid of children.get(tree[i]) ?? []) if (!tree.includes(pid)) tree.push(pid)
  return tree
}

/** The ids of berberine now: Electron main `root` and each process under it. */
export async function berberinePids(root) {
  return processTree(root, await run('ps', ['-A', '-o', 'pid=,ppid=']))
}

/**
 * The pass rule of one read of the front step. Before Bring all to front, the window of the second app must be over
 * sample (`over` 'cover'). After it, sample must be over that window (`over` 'sample'). Each time, the Space must be
 * the Space at the start of the step, and the front app must exist and must not be berberine. The front app does not
 * have to be the second app, and it can change. After the call, sample must have got no focus event: another app can
 * take the front again before the read, so a focus is the only trace of a moment with berberine in front.
 * @param read - `{ front, space, cover, sample, focus }`: the front app, the Space, the places of the two windows, and
 * after the call, the count of the focus events of sample, or null when the check could not count them.
 * @param space - the Space at the start of the step.
 * @param berberine - the process ids of berberine.
 * @param over - the window that must be over the other one.
 * @returns undefined when the read passes. Else `space` is true when the Space changed, and `reason` says why.
 */
export function frontRule(read, space, berberine, over) {
  if (read.space !== space) return { space: true, reason: `the Space changed from ${String(space)} to ${String(read.space)}` }
  if (over === 'sample' && read.focus !== 0) {
    return { space: false, reason: read.focus === null || read.focus === undefined ? 'the check could not count the focus events of sample'
      : `sample got ${String(read.focus)} focus events, so berberine was the front app` }
  }
  if (!Number.isInteger(read.front)) return { space: false, reason: 'macOS gave no front app' }
  if (berberine.includes(read.front)) return { space: false, reason: `berberine (process ${String(read.front)}) is the front app` }
  if (read.cover < 0 || read.sample < 0) return { space: false, reason: 'a window is not in the on-screen window list' }
  const top = read.cover < read.sample ? 'cover' : 'sample'
  if (top !== over) return { space: false, reason: over === 'cover' ? 'the window of the second app is not over sample' : 'sample is not over the window of the second app' }
  return undefined
}

/** Start the second app of tools/fixtures/shortcut-holder.mjs at `place`. Gives its process and its ready line. */
export async function startHolder(root, deadline, place) {
  const electron = createRequire(join(root, 'apps', 'desktop', 'package.json'))('electron')
  const env = { ...process.env, BERBERINE_SMOKE_HOLDER: JSON.stringify(place) }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(electron, [join(root, 'tools', 'fixtures', 'shortcut-holder.mjs')], { env, stdio: ['ignore', 'pipe', 'ignore'] })
  const ready = await new Promise((resolve) => {
    let text = ''
    const timer = setTimeout(() => { resolve({ ready: false, error: 'no ready line' }) }, Math.max(1, Math.min(deadline - Date.now(), 30_000)))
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

/** End the second app, and wait for its exit. An app that ignores SIGTERM gets SIGKILL after 3 s. */
export async function stopHolder(holder) {
  if (holder === undefined || holder.process.exitCode !== null || holder.process.signalCode !== null) return
  const gone = new Promise((resolve) => { holder.process.once('exit', resolve) })
  const timer = setTimeout(() => { holder.process.kill('SIGKILL') }, 3000)
  holder.process.kill()
  await Promise.race([gone, new Promise((resolve) => { setTimeout(resolve, 5000).unref() })])
  clearTimeout(timer)
}
