import assert from 'node:assert/strict'
import { apply } from '../src/index'
import { initialState, type State } from '../src/state'
import { enforced, judge, type VerifyScene } from '../page/verify'
import { normalize } from '../src/scene'

// A fake host: one state, actions by name, timers that a test fires by hand. As in berberine, only a mutation can
// write the state, so a write from a query or from ctx.widgets.update during setScene fails the test.
type Scope = { state: unknown; update: (f: (s: State) => State) => Promise<void> }
type Handler = (args: Record<string, unknown>, w: Scope) => unknown
let state: State = initialState()
const actions = new Map<string, { kind: string; handler: Handler }>()
const timers: (() => void)[] = []
const ctx = {
  widgets: {
    register: (def: { actions: { name: string; kind: string; handler: Handler }[] }) => { for (const a of def.actions) actions.set(a.name, a) },
    update: async () => { throw new Error('the test never runs a Venice job, so nothing may write through ctx.widgets.update') },
  },
  timeout: (cb: () => void) => { timers.push(cb); return () => { const i = timers.indexOf(cb); if (i >= 0) timers.splice(i, 1) } },
  logger: { warn: () => {} },
}
apply(ctx as never)
const call = async (name: string, args: Record<string, unknown>) => {
  const a = actions.get(name)
  if (!a) throw new Error(`no action ${name}`)
  const w: Scope = {
    get state() { return state },
    update: async (f) => {
      if (a.kind !== 'mutation') throw new Error(`the query ${name} cannot write`)
      state = f(state)
    },
  }
  return (await a.handler(args, w)) as Record<string, unknown>
}
const view = () => call('view', {}) as unknown as Promise<{ check: { id: number; scene: unknown } | null; notice: { kind: string; text: string } | null; rev: number }>
const tick = () => new Promise((r) => setImmediate(r))

/** The page: run verify on the check in the view and send the verdict, as library.tsx does. */
async function page(enforce: boolean) {
  await tick()
  const c = (await view()).check
  assert.ok(c, 'the view shows the check to the page')
  await call('act', { op: `verdict:${c.id}:${JSON.stringify(judge(c.scene as VerifyScene, enforce))}` })
}

const bench = { id: 'bench', shape: 'box', position: [0, 0.05, 0], size: [1, 0.1, 0.6] }
const good = { title: 'good', objects: [bench, { id: 'a', shape: 'box', position: [0, 0.15, 0], size: [0.1, 0.1, 0.1] }] }
const bad = { title: 'bad', objects: [bench, { id: 'a', shape: 'box', position: [0, 0.15, 0], size: [0.1, 0.1, 0.1] }, { id: 'b', shape: 'box', position: [0.09, 0.15, 0], size: [0.1, 0.1, 0.1] }] }

async function main() {
  // A scene that passes shows, with no notice.
  let p = call('setScene', { scene: good })
  await page(true)
  assert.deepEqual(await p, { ok: true, objects: 2, links: 0, warnings: [] })
  const shownId = (await view()).rev
  assert.equal(state.history[0]?.scene.title, 'good')
  assert.equal((await view()).check, null, 'the check is gone')

  // A scene that fails throws with the message, does not show, and leaves a notice. The scene on screen stays.
  p = call('setScene', { scene: bad })
  await page(true)
  await assert.rejects(p, /a and b overlap by 10 mm at 0 s/)
  assert.equal((await view()).rev, shownId, 'the scene on screen does not change')
  assert.equal(state.history.length, 1, 'the failed scene is not in the history')
  assert.equal((await view()).notice?.kind, 'refused')
  assert.match((await view()).notice?.text ?? '', /overlap by 10 mm/)

  // Debug mode: the scene shows anyway, the failures come back as warnings and go to the console.
  const warned: unknown[] = []
  const warn = console.warn
  console.warn = (...a: unknown[]) => { warned.push(a) }
  p = call('setScene', { scene: bad })
  await page(false)
  console.warn = warn
  const r = await p
  assert.equal(r.ok, true)
  assert.match(String((r.warnings as string[])[0]), /a and b overlap by 10 mm/)
  assert.equal(state.history[0]?.scene.title, 'bad', 'debug mode shows the failed scene')
  assert.equal((await view()).notice?.kind, 'warned')
  assert.equal(warned.length, 1, 'debug mode logs the failure as a warning')

  // A scene that passes clears the notice. Close also clears it.
  p = call('setScene', { scene: good })
  await page(true)
  await p
  assert.equal((await view()).notice, null)

  // No page: setScene throws after the wait, and says why. Nothing goes on screen.
  p = call('setScene', { scene: good })
  await tick()
  const before = state.history.length
  timers.at(-1)?.()
  await assert.rejects(p, /the widget window sent no verdict/)
  assert.equal(state.history.length, before)
  assert.equal((await view()).notice?.kind, 'refused')
  assert.equal((await view()).check, null)
  await call('act', { op: 'dismiss' })
  assert.equal((await view()).notice, null, 'Close clears the notice')

  // A verdict for no check, or a verdict that is not JSON, changes nothing.
  assert.equal((await call('act', { op: 'verdict:999:{"ok":true}' })).ok, false)
  assert.equal((await call('act', { op: 'verdict:1:nope' })).ok, false)

  // window.setScene in the console sends a stage op. The host makes a check, and the page answers it like any other.
  await call('act', { op: `stage:c1:${JSON.stringify(bad)}` })
  const staged = (await view()).check as { id: number; token: string | null } | null
  assert.equal(staged?.token, 'c1', 'the check carries the token of the console call')
  await page(true)
  assert.equal((await view()).notice?.kind, 'refused', 'a staged scene that fails is refused')
  assert.notEqual(state.history[0]?.prompt, 'Sent from the console')
  await call('act', { op: `stage:c2:${JSON.stringify(good)}` })
  await page(true)
  assert.equal(state.history[0]?.prompt, 'Sent from the console', 'a staged scene that passes shows')
  await call('act', { op: 'stage:c3:{"objects":[]}' })
  const broken = (await view()).check as { error: string | null; scene: unknown } | null
  assert.equal(broken?.scene, null)
  assert.match(broken?.error ?? '', /./, 'a scene that normalize refuses comes back as an error')
  await call('act', { op: `verdict:${(broken as unknown as { id: number }).id}:${JSON.stringify({ ok: false, error: broken?.error, debug: true })}` })
  assert.equal(state.history[0]?.prompt, 'Sent from the console')
  assert.equal(state.history[0]?.scene.title, 'good', 'debug mode cannot show a scene that normalize refused')

  // The flag: only window.VERIFY = false turns verify off.
  const g = globalThis as { VERIFY?: unknown }
  assert.equal(enforced(), true, 'the default is on')
  g.VERIFY = false
  assert.equal(enforced(), false)
  g.VERIFY = 0
  assert.equal(enforced(), true, 'only false turns it off')
  delete g.VERIFY
  const n = normalize(good)
  assert.ok(n.ok && judge(n.scene, true).ok)

  console.log('setscene-test: ok')
}
main().catch((e) => { console.error(e); process.exit(1) })
