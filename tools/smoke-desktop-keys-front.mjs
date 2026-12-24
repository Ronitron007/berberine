import { execFile, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'

function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 10_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => { if (error) reject(error); else resolve(String(stdout)) })
  })
}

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

export async function berberinePids(root) {
  return processTree(root, await run('ps', ['-A', '-o', 'pid=,ppid=']))
}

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

export async function stopHolder(holder) {
  if (holder === undefined || holder.process.exitCode !== null || holder.process.signalCode !== null) return
  const gone = new Promise((resolve) => { holder.process.once('exit', resolve) })
  const timer = setTimeout(() => { holder.process.kill('SIGKILL') }, 3000)
  holder.process.kill()
  await Promise.race([gone, new Promise((resolve) => { setTimeout(resolve, 5000).unref() })])
  clearTimeout(timer)
}
