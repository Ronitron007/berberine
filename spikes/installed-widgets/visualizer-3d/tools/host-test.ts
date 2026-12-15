import assert from 'node:assert/strict'
import { color, extractJson, normalize, vec, SCENE_SCHEMA } from '../src/scene'
import { fail, finish, initialState, put, recover, reduce, shown } from '../src/state'
import { askPart, generateScene, pickModel } from '../src/model'
import { BRIDGE_TOKEN } from '../src/bridgetoken'

const scene = { title: 'Chair', notes: 'A chair.', background: null, objects: [{ shape: 'box', position: [0, 0.5, 0], size: [1, 0.1, 1], rotation: null, color: '#a0703f', label: 'Seat', spin: null }], links: [] }

// normalize repairs what models get wrong
assert.equal(color('red'), '#d64545')
assert.equal(color('#ABC'), '#aabbcc')
assert.equal(color('banana'), '#9aa4b2')
assert.deepEqual(vec([1, 2], [0, 0, 0]), [1, 2, 0])
assert.deepEqual(vec({ x: 1, y: 2, z: 3 }, [0, 0, 0]), [1, 2, 3])
const n = normalize({ title: 'x', objects: [{ shape: 'blob', position: [0, 1], size: [0, -2, 1], color: 'blue', spin: [0, 0, 0] }], links: [{ from: [0, 0, 0], to: [0, 0, 0] }, { from: [0, 0, 0], to: [1, 0, 0], arrow: true }] })
assert.ok(n.ok)
if (n.ok) {
  const o = n.scene.objects[0]!
  assert.equal(o.shape, 'box')
  assert.deepEqual(o.position, [0, 1, 0])
  assert.ok(o.size.every((x) => x > 0), 'sizes are positive')
  assert.equal(o.color, '#3a6fd8')
  assert.equal(o.spin, null, 'zero spin is no spin')
  assert.equal(n.scene.links.length, 1, 'a link of zero length is dropped')
}
assert.equal(normalize({ objects: [] }).ok, false)
assert.equal(normalize('x').ok, false)
assert.equal(normalize({ objects: Array.from({ length: 900 }, () => scene.objects[0]) }).ok && (normalize({ objects: Array.from({ length: 900 }, () => scene.objects[0]) }) as { scene: { objects: unknown[] } }).scene.objects.length, 600)

// extractJson finds the object in fenced and thinking replies
assert.deepEqual(extractJson('<think>hm {no}</think>```json\n{"a":1}\n```'), { a: 1 })
assert.deepEqual(extractJson('Here: {"a":2} done'), { a: 2 })
assert.throws(() => extractJson('nothing'))

// every object in the schema lists all of its properties as required
const check = (s: { type?: unknown; properties?: Record<string, unknown>; required?: string[]; items?: unknown }) => {
  if (s.properties) assert.deepEqual([...(s.required ?? [])].sort(), Object.keys(s.properties).sort())
  for (const v of Object.values(s.properties ?? {})) check(v as never)
  if (s.items) check(s.items as never)
}
check(SCENE_SCHEMA as never)

// the reducer
let s = initialState()
let r = reduce(s, 'gen:a chair', 1000, false)
assert.equal(r.start, null, 'no key, no request')
assert.match(r.state.job.error, /install\.sh/)
r = reduce(s, 'gen:   ', 1000, true)
assert.equal(r.start, null, 'an empty prompt starts nothing')
r = reduce(s, 'gen:a chair: red', 1000, true)
assert.ok(r.start)
assert.equal(r.start!.job.prompt, 'a chair: red', 'a colon in the prompt survives')
assert.equal(r.start!.current, null)
s = r.state
assert.equal(s.chip, 'Building')
assert.equal(reduce(s, 'gen:another', 1100, true).start, null, 'one request at a time')
const ns = normalize(scene)
assert.ok(ns.ok)
if (!ns.ok) throw new Error('unreachable')
s = finish(s, 1, ns.scene, 4000, 'm1', 0.002)
assert.equal(s.job.status, 'idle')
assert.equal(shown(s)!.secs, 3)
assert.equal(s.chip, 'Chair')
r = reduce(s, 'refine:make it red', 5000, true)
assert.equal(r.start!.job.mode, 'refine')
assert.equal(r.start!.current!.title, 'Chair', 'a refine sends the scene on screen')
s = reduce(r.state, 'cancel', 5100, true).state
assert.equal(s.job.status, 'idle')
assert.equal(finish(s, 2, ns.scene, 6000, 'm1', null), s, 'a cancelled job result is dropped')
assert.equal(fail(s, 2, 'x'), s, 'a cancelled job failure is dropped')
s = put(s, ns.scene, 'from agent', 7000)
assert.equal(s.history.length, 2)
assert.equal(s.current, 2)
s = reduce(s, 'show:1', 7100, true).state
assert.equal(s.current, 1)
s = reduce(s, 'del:1', 7200, true).state
assert.equal(s.current, 2, 'removing the scene on screen shows the next one')
s = reduce(s, 'model:qwen-x', 0, true).state
assert.equal(s.model, 'qwen-x')
const w = reduce(s, 'gen:x', 0, true).state
assert.match(recover(w).job.error, /restarted/)

// Claude client with a fake bridge
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const ac = new AbortController()

async function main() {
  assert.equal(pickModel(''), 'opus', 'no pick means Opus')
  assert.equal(pickModel('gpt-x'), 'opus', 'an unknown model means Opus')
  assert.equal(pickModel('sonnet'), 'sonnet')

  const sent: { url: string; body: Record<string, unknown>; token: string }[] = []
  let call = 0
  const fake = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)), token: (init.headers as Record<string, string>)['x-claude-bridge-token'] ?? '' })
    call++
    return json({ text: call === 1 ? 'Sorry, I cannot.' : JSON.stringify(scene), usd: 0.01, secs: 3 })
  }) as unknown as typeof fetch
  const out = await generateScene({ model: 'sonnet', prompt: 'a chair', current: null, signal: ac.signal, fetchImpl: fake })
  assert.equal(out.tries, 2, 'a bad first answer gets one more try')
  assert.equal(out.scene.title, 'Chair')
  assert.equal(sent[0]!.url, 'http://127.0.0.1:47691/complete', 'the request goes to the bridge, not to an outside API')
  assert.equal(sent[0]!.token, BRIDGE_TOKEN, 'the request carries the bridge token')
  assert.equal(sent[0]!.body.model, 'sonnet')
  assert.match(String(sent[0]!.body.system), /THE JSON SHAPE/, 'Claude gets the schema as text')
  assert.match(String(sent[1]!.body.user), /YOUR LAST ANSWER:\nSorry, I cannot\./, 'the retry carries the bad answer')

  sent.length = 0; call = 1
  await generateScene({ model: 'opus', prompt: 'x', current: ns.ok ? ns.scene : null, signal: ac.signal, fetchImpl: fake })
  assert.match(String(sent[0]!.body.user), /CURRENT SCENE/)

  const down = (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
  await assert.rejects(generateScene({ model: 'opus', prompt: 'x', current: null, signal: ac.signal, fetchImpl: down }), /Claude Bridge does not answer/)
  const refused = (async () => json({ error: 'bad token' }, 401)) as unknown as typeof fetch
  await assert.rejects(generateScene({ model: 'opus', prompt: 'x', current: null, signal: ac.signal, fetchImpl: refused }), /refused the token/)
  const never = (async () => json({ text: 'no' })) as unknown as typeof fetch
  await assert.rejects(generateScene({ model: 'opus', prompt: 'x', current: null, signal: ac.signal, fetchImpl: never }), /after 2 tries/)

  const said = await askPart({ model: 'opus', scene: out.scene, part: 0, question: 'What is it?', signal: ac.signal, fetchImpl: (async () => json({ text: ' A seat. ' })) as unknown as typeof fetch })
  assert.equal(said, 'A seat.')
  console.log('host ok')
}
main().catch((e) => { console.error(e); process.exit(1) })
