import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cssShape, tsShape } from './shape.mjs'

const VERIFY = join(dirname(fileURLToPath(import.meta.url)), 'verify.mjs')
const roots = []

afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function verify(before, after) {
  const dir = mkdtempSync(join(tmpdir(), 'comment-verify-'))
  roots.push(dir)
  const write = (files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir })
  git('init', '-q')
  write(before)
  git('add', '.')
  git('commit', '-q', '-m', 'before')
  write(after)
  return spawnSync(process.execPath, [VERIFY, 'HEAD'], { cwd: dir, encoding: 'utf8' })
}

describe('verify', () => {
  it('passes when only comments changed', () => {
    const result = verify(
      { 'tools/a.mjs': '/** doc */\nconst a = "// text" // note\n', 'berberine/x/a.css': '/* c */\na { color: red }\n' },
      { 'tools/a.mjs': 'const a = "// text"\n', 'berberine/x/a.css': 'a { color: red }\n' },
    )
    assert.equal(result.stderr, '')
    assert.equal(result.status, 0)
  })

  it('fails when a token, a string that looks like a comment, or another file changed', () => {
    const before = { 'tools/a.mjs': 'const a = "// text" // note\n', 'berberine/x/a.css': 'a { color: red }\n', 'packages/x.ts': '// DSH\n' }
    for (const [file, text] of [
      ['tools/a.mjs', 'const a = ""\n'],
      ['tools/a.mjs', 'const b = "// text"\n'],
      ['berberine/x/a.css', 'a { color: blue }\n'],
      ['packages/x.ts', '\n'],
    ]) {
      const result = verify(before, { [file]: text })
      assert.equal(result.status, 1, text)
      assert.ok(result.stderr.startsWith(`${file}: `), result.stderr)
    }
  })

  it('fails when nothing changed', () => {
    assert.equal(verify({ 'tools/a.mjs': 'run()\n' }, {}).status, 1)
  })
})

describe('tsShape', () => {
  const same = (a, b) => assert.deepEqual(tsShape(a, 'a.tsx'), tsShape(b, 'a.tsx'))
  const differs = (a, b) => assert.notDeepEqual(tsShape(a, 'a.tsx'), tsShape(b, 'a.tsx'))

  it('ignores comments, empty JSX expressions and the line breaks around them', () => {
    same('// x\nconst a = 1 /* y */\nrun(a) // z\n', 'const a = 1\nrun(a)\n')
    same('const a = <p>\n  {/* c */}\n  one\n</p>\n', 'const a = <p>\n  one\n</p>\n')
  })

  it('sees a change in templates, regular expressions, JSX text and statement ends', () => {
    differs('run(`a /* b */`)\n', 'run(`a `)\n')
    differs('run(/\\/\\/ a/)\n', 'run(/\\/\\//)\n')
    differs('const a = <p>one // two</p>\n', 'const a = <p>one</p>\n')
    differs('const a = <p>foo{/* c */}\nbar</p>\n', 'const a = <p>foo\nbar</p>\n')
    differs('const a = <p><b/> {/* c */}\n</p>\n', 'const a = <p><b/>\n</p>\n')
    differs('const f = () => { return /*\n*/ 1 }\n', 'const f = () => { return 1 }\n')
  })

  it('refuses a file that does not parse', () => {
    assert.throws(() => tsShape('const = 1\n', 'a.ts'), /a\.ts/u)
  })
})

describe('cssShape', () => {
  const shape = (source) => cssShape(source, 'a.css')

  it('ignores comments, and keeps strings and the spaces between words', () => {
    assert.deepEqual(shape('/* a */\na b { /* c */ color: red; }\n'), shape('a b { color: red; }\n'))
    assert.notDeepEqual(shape('a b { color: red }'), shape('ab { color: red }'))
    assert.notDeepEqual(shape('a { content: "/* x */" }'), shape('a { content: "" }'))
    assert.notDeepEqual(shape('.a/* c */ .b {}'), shape('.a.b {}'))
  })

  it('sees two tokens become one', () => {
    assert.notDeepEqual(shape('@media screen and/* */(width) {}'), shape('@media screen and(width) {}'))
    assert.notDeepEqual(shape('a { margin: 1/* */px }'), shape('a { margin: 1px }'))
  })
})
