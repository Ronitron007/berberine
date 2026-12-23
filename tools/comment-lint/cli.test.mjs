import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = join(dirname(fileURLToPath(import.meta.url)), 'cli.mjs')
const roots = []

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })

function makeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'comment-lint-'))
  roots.push(dir)
  git(dir, 'init', '-q')
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  return dir
}

const run = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' })

afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('cli', () => {
  it('stops a staged file with a comment, and names the file, the line and the fix command', () => {
    const dir = makeRepo({ 'tools/a.mjs': 'const a = 1\n// note\n', 'tools/b.mjs': 'const b = 1\n' })
    git(dir, 'add', '.')
    const result = run(dir)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /1 comment found/u)
    assert.match(result.stderr, /tools\/a\.mjs:2 {2}\/\/ note/u)
    assert.match(result.stderr, /cli\.mjs --fix/u)
  })

  it('reads the staged content, not the working tree', () => {
    const dir = makeRepo({ 'tools/a.mjs': 'const a = 1\n' })
    git(dir, 'add', '.')
    writeFileSync(join(dir, 'tools/a.mjs'), 'const a = 1\n// later\n')
    assert.equal(run(dir).status, 0)
  })

  it('passes a repo with no comments in its own code, and ignores files outside the scope', () => {
    const dir = makeRepo({ 'tools/a.mjs': 'const a = 1\n', 'packages/x/index.ts': '// DSH code\n', 'berberine/mcp/package.json': '{}\n' })
    git(dir, 'add', '.')
    assert.equal(run(dir, '--all').status, 0)
  })

  it('prints records with --json and --all', () => {
    const dir = makeRepo({ 'berberine/x/page.css': '/* c */\na { color: red }\n' })
    git(dir, 'add', '.')
    const result = run(dir, '--all', '--json')
    assert.equal(result.status, 1)
    assert.deepEqual(JSON.parse(result.stdout), [{ file: 'berberine/x/page.css', line: 1, text: '/* c */' }])
  })

  it('removes comments with --fix and then passes', () => {
    const dir = makeRepo({
      'tools/a.mjs': '/** doc */\nconst a = 1 // note\n',
      'berberine/x/page.css': '/* c */\na { color: red }\n',
    })
    git(dir, 'add', '.')
    const fixed = run(dir, '--all', '--fix')
    assert.equal(fixed.status, 0)
    assert.match(fixed.stdout, /removed 3 comments from 2 files/u)
    assert.equal(readFileSync(join(dir, 'tools/a.mjs'), 'utf8'), 'const a = 1\n')
    assert.equal(readFileSync(join(dir, 'berberine/x/page.css'), 'utf8'), 'a { color: red }\n')
    assert.equal(run(dir, '--all').status, 0)
  })

  it('does not write a file whose tokens change, names it, and still fixes the other files', () => {
    const css = '@media screen and/* c */(width) {}\n'
    const dir = makeRepo({ 'berberine/x/page.css': css, 'tools/a.mjs': 'const a = 1 // note\n' })
    git(dir, 'add', '.')
    const fixed = run(dir, '--all', '--fix')
    assert.equal(fixed.status, 1)
    assert.match(fixed.stderr, /1 file not changed.*by hand/u)
    assert.match(fixed.stderr, /berberine\/x\/page\.css: token \d+ was/u)
    assert.equal(readFileSync(join(dir, 'berberine/x/page.css'), 'utf8'), css)
    assert.equal(readFileSync(join(dir, 'tools/a.mjs'), 'utf8'), 'const a = 1\n')
  })

  it('refuses an unknown flag', () => {
    const dir = makeRepo({ 'tools/a.mjs': 'const a = 1\n' })
    assert.equal(run(dir, '--nope').status, 2)
  })
})
