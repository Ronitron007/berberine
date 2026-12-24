import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { duplicatesIn, isCompared } from './slop-rule.mjs'

const JSCPD = fileURLToPath(new URL('../../node_modules/.bin/jscpd', import.meta.url))

const ORIGINAL = `export async function readToken(base, name) {
  const deadline = Date.now() + 90_000
  let answer
  while (Date.now() < deadline) {
    answer = await fetch(new URL('/api/token', base), { method: 'POST', body: JSON.stringify({ name }) })
    if (answer.status === 200) {
      const issued = await answer.json()
      return issued.token
    }
    await delay(500)
  }
  throw new Error('no token: ' + String(answer?.status))
}
`
const RENAMED = `const fetchKey = async (origin, label) => {
  const until = Date.now() + 90_000
  let reply
  while (Date.now() < until) {
    reply = await fetch(new URL('/api/token', origin), { method: 'POST', body: JSON.stringify({ name: label }) })
    if (reply.status === 200) {
      const given = await reply.json()
      return given.token
    }
    await delay(500)
  }
  throw new Error('no token: ' + String(reply?.status))
}
`
const RENAMED_AND_EDITED = RENAMED
  .replace('  let reply\n', "  if (label === '') throw new Error('no label')\n  let reply\n")
  .replace("'no token: '", "'the host gave no key: '")
const SAME_OUTLINE = `export async function closeWindows(app, slug) {
  const windows = app.windowsOf(slug)
  let closed = 0
  for (const window of windows) {
    if (window.isDestroyed()) continue
    window.removeAllListeners('closed')
    if (window.isVisible()) {
      const bounds = window.getBounds()
      app.store.save(slug, bounds)
    }
    window.destroy()
    closed += 1
  }
  if (closed === 0) app.log.warn('no window of ' + slug)
}
`
const UNRELATED_PAIR = `export function sizeLabel(bytes, locale) {
  const units = ['B', 'KB', 'MB', 'GB']
  let rest = bytes
  let step = 0
  while (rest >= 1024 && step < units.length - 1) {
    rest /= 1024
    step += 1
  }
  const digits = rest < 10 && step > 0 ? 1 : 0
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: digits })
  return format.format(rest) + ' ' + units[step]
}
`

const STOP_HOST = `async function stopHost() {
  if (child === undefined || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
  await exited
  clearTimeout(timer)
}
`
const inApply = (...sources) => `export function apply(ctx) {\n${sources.map((source) => source.replace('export ', '')).join('')}}\n`

const scan = (tree) => duplicatesIn(Object.entries(tree).map(([path, source]) => ({ path, source })), JSCPD)
const failuresOf = (tree, known = []) => scan(tree).compare(known).failures

const A = 'tools/a.mjs'
const B = 'tools/b.mjs'
const C = 'tools/c.mjs'
const D = 'tools/d.mjs'

describe('R3 duplicate-code: what it finds', () => {
  it('finds an exact copy and a copy with other names, in another file type too', () => {
    const [exact] = failuresOf({ [A]: ORIGINAL, [B]: ORIGINAL })
    assert.match(exact, /tools\/a\.mjs:1-13 \(readToken\) is the same code as tools\/b\.mjs:1-13 \(readToken\), 13 lines\. Keep one/)
    const [renamed] = failuresOf({ [A]: ORIGINAL, [B]: ORIGINAL.replaceAll('readToken', 'fetchKey').replaceAll('answer', 'reply').replaceAll('deadline', 'until') })
    assert.match(renamed, /same code with other names as tools\/b\.mjs:\d+-\d+ \(fetchKey\)/)
    const [asArrow] = failuresOf({ [A]: ORIGINAL, [B]: RENAMED })
    assert.match(asArrow, /\(readToken\) is \d+% the same as tools\/b\.mjs:1-13 \(fetchKey\)/)
    const [typed] = failuresOf({ [A]: ORIGINAL, 'berberine/demo/src/index.ts': RENAMED.replace('(origin, label)', '(origin: string, label: string)') })
    assert.match(typed, /berberine\/demo\/src\/index\.ts:\d+-\d+ \(fetchKey\)/)
  })

  it('finds a copy with other names, one more statement, and another text', () => {
    const [failure] = failuresOf({ [A]: ORIGINAL, [B]: RENAMED_AND_EDITED })
    assert.match(failure, /\(readToken\).*\(fetchKey\)/)
  })

  it('finds a copied table between a .ts file and a .tsx file', () => {
    const table = (name) => `const ${name} = z.object({\n${['id', 'name', 'keys', 'status', 'order'].map((key) => `  ${key}: z.string().min(1).max(80),\n`).join('')}  isDefault: z.boolean(),\n})\nexport default ${name}\n`
    const [failure] = failuresOf({ 'berberine/demo/src/row.ts': table('rowSchema'), 'berberine/demo/src/view.tsx': table('ViewRow') })
    assert.match(failure, /\(rowSchema\) is the same code with other names as .*\(ViewRow\)/)
  })

  it('names the inner function that has the copy', () => {
    const [failure] = failuresOf({ [A]: inApply(UNRELATED_PAIR, ORIGINAL), [B]: ORIGINAL })
    assert.match(failure, /tools\/a\.mjs:\d+-\d+ \(apply\.readToken\)/)
  })

  it('names a method of a class and a function in an object', () => {
    const method = ORIGINAL.replace('export async function ', 'async ')
    const [failure] = failuresOf({ [A]: `export class Host {\n${method}}\n`, [B]: `export const host = {\n${ORIGINAL.replace('export async function readToken', 'readToken: async function ')}}\n` })
    assert.match(failure, /\(Host\.readToken\).*\(host\.readToken\)/)
  })

  it('finds a copied row of functions that are all short', () => {
    const row = ['open', 'close', 'hide', 'focus', 'blur'].map((name) => `export function ${name}Window(app, slug) {\n  const window = app.windowOf(slug)\n  window.${name}({ animate: true })\n}\n`).join('')
    assert.equal(failuresOf({ [A]: row, [B]: row }).length, 1)
  })

  it('passes a tree with no code', () => {
    assert.deepEqual(scan({}).groups, [])
  })

  it('gives the lines of the original file', () => {
    const [failure] = failuresOf({ [A]: `${'export const x = 1\n'.repeat(4)}${ORIGINAL}`, [B]: ORIGINAL })
    assert.match(failure, /tools\/a\.mjs:5-17/)
  })

  it('passes two functions with the same outline, the same imports, and a list that repeats its rows', () => {
    assert.deepEqual(failuresOf({ [A]: ORIGINAL, [B]: SAME_OUTLINE, [C]: UNRELATED_PAIR }), [])
    const imports = Array.from({ length: 12 }, (_, i) => `import {\n  part${i}, other${i},\n} from './part${i}.mjs'`).join('\n')
    assert.deepEqual(failuresOf({ [A]: `${imports}\nexport const a = 1\n`, [B]: `${imports}\nexport const b = [2]\n` }), [])
    const rows = Array.from({ length: 14 }, (_, i) => `  { id: name${i}, title: text${i}, order: 1 },`).join('\n')
    assert.deepEqual(failuresOf({ [A]: `export const rows = [\n${rows}\n]\n` }), [])
  })

  it('reads product code and tools, and no test or story', () => {
    for (const path of ['berberine/mcp/src/index.ts', 'berberine/shell/src/ui/input.tsx', 'apps/desktop/src/berberine-dock.ts', 'tools/canvas.mjs', 'tools/fixtures/deep/kit-cli.mjs']) assert.ok(isCompared(path), path)
    for (const path of ['berberine/mcp/tests/seed.ts', 'berberine/a/src/x.spec.ts', 'berberine/storybook/stories/input.stories.tsx', 'tools/a.test.mjs', 'packages/core/src/index.ts', 'apps/desktop/src/main.ts', 'berberine/mcp/widget/seed/scene-slot/page/vendor/scene.js']) assert.ok(!isCompared(path), path)
  })
})

describe('R3 duplicate-code: known duplicates', () => {
  const known = scan({ [A]: ORIGINAL, [B]: RENAMED, [C]: ORIGINAL }).groups

  it('keeps one group for all copies of one function', () => {
    assert.deepEqual(known, [['tools/a.mjs#readToken', 'tools/b.mjs#fetchKey', 'tools/c.mjs#readToken']])
  })

  it('passes when lines move, a copy changes, or one copy goes', () => {
    assert.deepEqual(failuresOf({ [A]: `export const x = 1\n\n${ORIGINAL}`, [B]: RENAMED, [C]: ORIGINAL }, known), [])
    assert.deepEqual(failuresOf({ [A]: ORIGINAL, [B]: RENAMED_AND_EDITED, [C]: ORIGINAL }, known), [])
    for (const gone of [A, B, C]) {
      const tree = { [A]: ORIGINAL, [B]: RENAMED, [C]: ORIGINAL }
      delete tree[gone]
      const { failures, improvements } = scan(tree).compare(known)
      assert.deepEqual(failures, [], gone)
      assert.equal(improvements.length, 1)
    }
  })

  it('passes when a copy moves to another file, and when either copy gets another name in its file', () => {
    assert.deepEqual(failuresOf({ [A]: ORIGINAL, [D]: RENAMED, [C]: ORIGINAL }, known), [])
    assert.deepEqual(failuresOf({ 'tools/0.mjs': ORIGINAL, [B]: RENAMED, [C]: ORIGINAL }, known), [])
    const pair = scan({ [A]: ORIGINAL, [B]: RENAMED }).groups
    assert.deepEqual(failuresOf({ [A]: ORIGINAL, [B]: RENAMED.replace('fetchKey', 'askKey') }, pair), [])
    assert.deepEqual(failuresOf({ [A]: ORIGINAL.replace('readToken', 'askToken'), [B]: RENAMED }, pair), [])
  })

  it('passes when both copies move out of the function around them', () => {
    const copies = [ORIGINAL, ORIGINAL.replace('readToken', 'readKey')]
    const inner = scan({ [A]: inApply(...copies) }).groups
    assert.deepEqual(inner, [['tools/a.mjs#apply.readKey', 'tools/a.mjs#apply.readToken']])
    assert.deepEqual(failuresOf({ [A]: copies.join('') }, inner), [])
  })

  it('knows each function of a copied row of functions, so an edit of one keeps the others known', () => {
    const row = [ORIGINAL, STOP_HOST, UNRELATED_PAIR]
    const rows = scan({ [A]: row.join(''), [B]: row.join('') }).groups
    assert.deepEqual(rows.map((group) => group[0]), ['tools/a.mjs#readToken', 'tools/a.mjs#sizeLabel', 'tools/a.mjs#stopHost'])
    for (const index of row.keys()) {
      const without = row.toSpliced(index, 1).join('')
      const edited = row.with(index, row[index].replace('{\n', "{\n  console.info('one more step')\n")).join('')
      assert.deepEqual(failuresOf({ [A]: without, [B]: row.join('') }, rows), [])
      assert.deepEqual(failuresOf({ [A]: edited, [B]: row.join('') }, rows), [])
    }
  })

  it('keeps a short function of a copied row, and no single line, in the baseline', () => {
    const short = 'function check(name, ok) {\n  results.push({ name, ok })\n  console.log(name)\n}\n'
    const row = `const home = join(work, 'home')\nconst results = []\n${short}${ORIGINAL}`
    assert.deepEqual(scan({ [A]: row, [B]: row }).groups, [['tools/a.mjs#check', 'tools/b.mjs#check'], ['tools/a.mjs#readToken', 'tools/b.mjs#readToken']])
  })

  it('fails for a new copy next to a known one, and names only the new one', () => {
    const row = scan({ [A]: ORIGINAL, [B]: ORIGINAL }).groups
    const failures = failuresOf({ [A]: ORIGINAL + STOP_HOST, [B]: ORIGINAL + STOP_HOST }, row)
    assert.equal(failures.length, 1)
    assert.match(failures[0], /\(stopHost\).*\(stopHost\)/)
  })

  it('tells how to accept a false alarm, and passes after that', () => {
    const [failure] = failuresOf({ [A]: ORIGINAL, [B]: RENAMED })
    const [, group] = /add (\[.*\]) to "duplicates" in tools\/slop-baseline\.json/.exec(failure)
    assert.deepEqual(failuresOf({ [A]: ORIGINAL, [B]: RENAMED }, [JSON.parse(group)]), [])
  })

  it('fails for one more copy, with the same name too', () => {
    const failures = failuresOf({ [A]: ORIGINAL, [B]: RENAMED, [C]: ORIGINAL, [D]: ORIGINAL }, known)
    assert.ok(failures.length > 0 && failures.every((failure) => failure.includes(D)), failures.join('\n'))
  })

  it('gives the place of a removed copy to one copy only', () => {
    const failures = failuresOf({ [A]: ORIGINAL, [B]: RENAMED, [D]: ORIGINAL, 'tools/e.mjs': ORIGINAL }, known)
    assert.ok(failures.length > 0, 'two new copies took the place of one')
  })

  it('does not let another duplicate in after one goes, in the same files too', () => {
    const other = UNRELATED_PAIR.replace('sizeLabel', 'byteLabel')
    assert.equal(failuresOf({ [C]: UNRELATED_PAIR, [D]: other }, known).length, 1)
    assert.equal(failuresOf({ [A]: UNRELATED_PAIR, [B]: other }, known).length, 1)
  })
})
