import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { trackedPaths } from './comment-lint/git.mjs'
import { isChecked } from './comment-lint/scope.mjs'

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLOP_CHECK = join(REPO_ROOT, 'tools', 'slop-check.mjs')
const SLOP_OXLINT = join(REPO_ROOT, 'tools', 'slop-oxlint.json')
const SLOP_HOOK = join(REPO_ROOT, '.claude', 'hooks', 'slop-gate.sh')
const PRE_COMMIT_HOOK = join(REPO_ROOT, '.githooks', 'pre-commit')
const roots = []

function makeFixtureRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'berberine-slop-test-'))
  roots.push(dir)
  execFileSync('git', ['init', '-q'], { cwd: dir })
  mkdirSync(join(dir, 'berberine', 'demo', 'src'), { recursive: true })
  mkdirSync(join(dir, 'apps', 'desktop', 'src'), { recursive: true })
  mkdirSync(join(dir, 'apps', 'desktop', 'tests'), { recursive: true })
  mkdirSync(join(dir, 'tools'), { recursive: true })
  copyFileSync(SLOP_OXLINT, join(dir, 'tools', 'slop-oxlint.json'))
  copyFileSync(SLOP_CHECK, join(dir, 'tools', 'slop-check.mjs'))
  for (const folder of ['comment-lint', 'duplicate-code']) cpSync(join(REPO_ROOT, 'tools', folder), join(dir, 'tools', folder), { recursive: true })
  writeFileSync(join(dir, 'CLAUDE.md'), '# berberine\n\nShort index.\n')
  writeFileSync(join(dir, 'berberine', 'demo', 'src', 'index.ts'), 'export function add(a: number, b: number): number { return a + b }\n')
  writeFileSync(join(dir, 'tools', 'sample.mjs'), 'export function ok(v) { return v === 1 }\n')
  runCheck(dir, ['--write-baseline'])
  return dir
}

function runCheck(root, extra = []) {
  try {
    const stdout = execFileSync(process.execPath, [SLOP_CHECK, '--root', root, ...extra], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { status: 0, output: stdout }
  } catch (error) {
    return { status: error.status ?? 1, output: `${error.stdout ?? ''}\n${error.stderr ?? ''}` }
  }
}

function runHook(cwd, command) {
  const payload = JSON.stringify({ cwd, tool_input: { command } })
  const stdout = execFileSync('/bin/sh', [SLOP_HOOK], { input: payload, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
  return stdout.trim() === '' ? null : JSON.parse(stdout)
}

afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('tools/slop-check.mjs Tier-1 gates', () => {
  it('passes on a clean fixture repo', () => {
    const dir = makeFixtureRepo()
    const res = runCheck(dir)
    assert.equal(res.status, 0, res.output)
  })

  it('R1: rejects unused variables in tools/*.mjs and duplicate imports in berberine/', () => {
    const dir = makeFixtureRepo()
    writeFileSync(join(dir, 'tools', 'sample.mjs'), 'const dead = 1\nexport function ok(v) { return v === 1 }\n')
    const res = runCheck(dir, ['--skip-dup'])
    assert.equal(res.status, 1)
    assert.match(res.output, /R1 lint/)
    assert.match(res.output, /no-unused-vars/)
  })

  it('R2: rejects files >400 lines, functions >80 lines, and +1 line growth on baselined files', () => {
    const dir = makeFixtureRepo()
    const big = Array.from({ length: 405 }, (_, i) => `export const v${i} = ${i}`).join('\n') + '\n'
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'big.ts'), big)
    const res = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(res.status, 1)
    assert.match(res.output, /R2 file-size/)

    runCheck(dir, ['--write-baseline', '--skip-lint', '--skip-dup'])
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'big.ts'), `${big}export const extra = 1\n`)
    const grew = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(grew.status, 1)
    assert.match(grew.output, /has 407 > limit 406/)

    const longFn = `export function huge() {\n${Array.from({ length: 82 }, (_, i) => `  const a${i} = ${i}; void a${i}`).join('\n')}\n}\n`
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'fn.ts'), longFn)
    const fnRes = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(fnRes.status, 1)
    assert.match(fnRes.output, /R2 fn-size/)
  })

  it('reads no bundled code in a vendor folder of a seed widget, and still reads the rest of the seed widget', () => {
    const dir = makeFixtureRepo()
    const bundled = `/* a bundle */\nvar a = 1\n${'a++\n'.repeat(500)}`
    const write = (folder) => {
      const path = join(dir, 'berberine', 'mcp', 'widget', 'seed', 'demo', ...folder)
      mkdirSync(path, { recursive: true })
      writeFileSync(join(path, 'bundle.js'), bundled)
    }
    write(['page', 'vendor'])
    write(['src', 'vendor'])
    const vendored = runCheck(dir)
    assert.equal(vendored.status, 0, vendored.output)

    write(['src'])
    const own = runCheck(dir)
    assert.equal(own.status, 1)
    for (const rule of [/R1 lint/, /R2 file-size/, /R9 comments/]) assert.match(own.output, rule)
  })

  const bootHost = [
    'export function bootHost(port, token, home) {',
    '  const env = { PORT: String(port), TOKEN: String(token), HOME: String(home) }',
    '  const list = Object.entries(env).map(([k, v]) => `${k}=${v}`)',
    '  if (list.length === 0) throw new Error("empty env")',
    '  const header = list.join(";")',
    '  const digest = header.split("").reverse().join("")',
    '  return { env, list, header, digest, ready: true }',
    '}',
    '',
  ].join('\n')
  const startServer = bootHost.replaceAll('bootHost', 'startServer').replaceAll('port', 'socket').replaceAll('home', 'folder').replaceAll('token', 'secret')

  it('R3: rejects a new copy with other names, keeps the duplicates of the baseline, and drops the cleared ones with --ratchet', () => {
    const dir = makeFixtureRepo()
    writeFileSync(join(dir, 'tools', 'dup-a.mjs'), bootHost)
    writeFileSync(join(dir, 'tools', 'dup-b.mjs'), startServer)
    const res = runCheck(dir, ['--skip-lint'])
    assert.equal(res.status, 1)
    assert.match(res.output, /R3 duplicate-code: tools\/dup-a\.mjs:1-8 \(bootHost\) is the same code with other names as tools\/dup-b\.mjs:1-8 \(startServer\)/)

    runCheck(dir, ['--write-baseline', '--skip-lint'])
    const known = runCheck(dir, ['--skip-lint'])
    assert.equal(known.status, 0, known.output)

    rmSync(join(dir, 'tools', 'dup-b.mjs'))
    assert.equal(runCheck(dir, ['--skip-lint', '--ratchet']).status, 0)
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'tools', 'slop-baseline.json'), 'utf8')).duplicates, [])
  })

  it('R3: reads the staged content in a commit', () => {
    const dir = makeFixtureRepo()
    writeFileSync(join(dir, 'tools', 'dup-a.mjs'), bootHost)
    writeFileSync(join(dir, 'tools', 'dup-b.mjs'), startServer)
    execFileSync('git', ['add', '.'], { cwd: dir })
    writeFileSync(join(dir, 'tools', 'dup-b.mjs'), 'export const b = 1\n')
    assert.match(runCheck(dir, ['--skip-lint']).output, /R3 duplicate-code/)

    execFileSync('git', ['add', '.'], { cwd: dir })
    writeFileSync(join(dir, 'tools', 'dup-b.mjs'), startServer)
    const onlyWorktree = runCheck(dir, ['--skip-lint'])
    assert.equal(onlyWorktree.status, 0, onlyWorktree.output)
  })

  it('R3: with a jscpd that is too old, stops with the install command', () => {
    const dir = makeFixtureRepo()
    mkdirSync(join(dir, 'node_modules', '.bin'), { recursive: true })
    writeFileSync(join(dir, 'node_modules', '.bin', 'jscpd'), '#!/bin/sh\necho "unexpected argument" >&2\nexit 2\n', { mode: 0o755 })
    const res = runCheck(dir, ['--skip-lint'])
    assert.equal(res.status, 1)
    assert.match(res.output, /FAIL \(1 violation\):\n {2}- R3 duplicate-code: jscpd is missing, is too old, .*Run "corepack pnpm install --frozen-lockfile".*\nunexpected argument/)
  })

  it('R4: rejects new type escapes and unannotated silent catches, but allows // ignore-error:', () => {
    const dir = makeFixtureRepo()
    const cast = ['as', 'unknown'].join(' ')
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'bad.ts'), `export const x = (1 ${cast} as number)\nexport const y = Promise.resolve().catch(() => undefined)\n`)
    const res = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(res.status, 1)
    assert.match(res.output, /R4 type-escapes/)
    assert.match(res.output, /R4 silent-catches/)

    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'bad.ts'), 'export const y = Promise.resolve().catch(() => undefined) // ignore-error: intentional cleanup\n')
    const ok = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(ok.status, 0, ok.output)
  })

  it('R5/R6/R7/R8: rejects singletons, test backdoors, cross-package test imports, CLAUDE.md growth, and inline HTML', () => {
    const dir = makeFixtureRepo()
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'state.ts'), 'let globalCount = 0\nexport const next = () => ++globalCount\n')
    writeFileSync(join(dir, 'tools', 'probe.mjs'), `export const p = () => globalThis.${'__dw'}Probe\n`)
    writeFileSync(join(dir, 'apps', 'desktop', 'tests', 'berberine-cross.spec.ts'), "export const u = new URL('../../../berberine/shell/src/a.ts', import.meta.url)\n")
    writeFileSync(join(dir, 'apps', 'desktop', 'src', 'berberine-bar.ts'), `export const u = '${'data:text'}/html,hi'\n`)
    writeFileSync(join(dir, 'CLAUDE.md'), `# berberine\n\n${'x'.repeat(400)}\n`)

    const res = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(res.status, 1)
    assert.match(res.output, /R5 singletons/)
    assert.match(res.output, /R5 test-backdoors/)
    assert.match(res.output, /R6 cross-package-test/)
    assert.match(res.output, /R7 claude-md-budget/)
    assert.match(res.output, /R8 inline-html/)
  })

  it('R9: rejects a comment in each file that the comment linter checks, and keeps the comments that a tool reads', () => {
    const dir = makeFixtureRepo()
    mkdirSync(join(dir, 'apps', 'desktop', 'renderer'), { recursive: true })
    writeFileSync(join(dir, 'tools', 'sample.mjs'), 'export function ok(v) { return v === 1 }\n// note\n')
    writeFileSync(join(dir, 'apps', 'desktop', 'renderer', 'berberine-bar.css'), '/* note */\na { color: red }\n')
    const res = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(res.status, 1)
    assert.match(res.output, /R9 comments: tools\/sample\.mjs \(lines: 2\) has 1 > limit 0/)
    assert.match(res.output, /R9 comments: apps\/desktop\/renderer\/berberine-bar\.css \(lines: 1\)/)

    writeFileSync(join(dir, 'tools', 'sample.mjs'), '// oxlint-disable-next-line no-console\nexport const ok = (v) => console.log(v)\n')
    rmSync(join(dir, 'apps', 'desktop', 'renderer', 'berberine-bar.css'))
    const kept = runCheck(dir, ['--skip-lint', '--skip-dup'])
    assert.equal(kept.status, 0, kept.output)
  })

  it('R9: reads the staged content in a commit, and the worktree when nothing is staged', () => {
    const dir = makeFixtureRepo()
    const file = join(dir, 'tools', 'sample.mjs')
    const clean = "export const ok = 'é'\n"
    const check = () => runCheck(dir, ['--skip-lint', '--skip-dup'])
    writeFileSync(file, `${clean}// note\n`)
    assert.match(check().output, /R9 comments: tools\/sample\.mjs .*removes the comments\.$/m)

    execFileSync('git', ['add', '.'], { cwd: dir })
    assert.match(check().output, /R9 comments: tools\/sample\.mjs .*Then stage the file again\.$/m)
    writeFileSync(file, clean)
    const onlyStaged = check()
    assert.equal(onlyStaged.status, 1)
    assert.match(onlyStaged.output, /tools\/sample\.mjs \(lines: 2\).*Only the staged file has them\. Stage it again: git add tools\/sample\.mjs/)

    execFileSync('git', ['add', '.'], { cwd: dir })
    writeFileSync(file, `${clean}// later\n`)
    const onlyWorktree = check()
    assert.equal(onlyWorktree.status, 0, onlyWorktree.output)
  })

  it('R9: with no installed packages, passes staged docs, and stops staged code with the install command', () => {
    const dir = makeFixtureRepo()
    const git = (...args) => execFileSync('git', args, { cwd: dir })
    const check = () => spawnSync(process.execPath, [join(dir, 'tools', 'slop-check.mjs'), '--root', dir, '--skip-lint', '--skip-dup'], { encoding: 'utf8' })
    writeFileSync(join(dir, 'README.md'), 'text\n')
    git('add', 'README.md')
    const docs = check()
    assert.equal(docs.status, 0, docs.stderr)
    assert.match(docs.stderr, /skipped R3 and R9, because these packages are missing: typescript, css-tree\. Run/)

    git('add', 'tools/sample.mjs')
    const code = check()
    assert.equal(code.status, 1)
    assert.match(code.stderr, /these packages are missing: typescript, css-tree\. Run "corepack pnpm install --frozen-lockfile"/)
  })

  it('R9: says that it was skipped when only css-tree is missing, and R3 still runs', () => {
    const dir = makeFixtureRepo()
    mkdirSync(join(dir, 'node_modules', '.bin'), { recursive: true })
    symlinkSync(join(REPO_ROOT, 'node_modules', 'typescript'), join(dir, 'node_modules', 'typescript'))
    writeFileSync(join(dir, 'tools', 'dup-a.mjs'), bootHost)
    writeFileSync(join(dir, 'tools', 'dup-b.mjs'), startServer)
    const { status, stderr } = spawnSync(process.execPath, [join(dir, 'tools', 'slop-check.mjs'), '--root', dir, '--skip-lint'], { cwd: REPO_ROOT, encoding: 'utf8' })
    assert.equal(status, 1)
    assert.match(stderr, /skipped R9, because these packages are missing: css-tree\. Run/)
    assert.match(stderr, /R3 duplicate-code: tools\/dup-a/)
  })

  it('--ratchet lowers baseline ceilings when debt decreases', () => {
    const dir = makeFixtureRepo()
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'state.ts'), 'let a = 1\nlet b = 2\nexport const sum = () => a + b\n')
    runCheck(dir, ['--write-baseline', '--skip-lint', '--skip-dup'])
    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'state.ts'), 'let a = 1\nexport const sum = () => a\n')
    const rat = runCheck(dir, ['--ratchet', '--skip-lint', '--skip-dup'])
    assert.equal(rat.status, 0, rat.output)
    const updated = JSON.parse(readFileSync(join(dir, 'tools', 'slop-baseline.json'), 'utf8'))
    assert.equal(updated.singletons['berberine/demo/src/state.ts'], 1)
  })

  it('slop-gate.sh ignores non-commit/push commands, allows clean commit/push, and denies violating commit/PR', () => {
    const dir = makeFixtureRepo()
    assert.equal(runHook(dir, 'git status'), null)
    assert.equal(runHook(dir, 'git commit -m "ok"'), null)
    assert.equal(runHook(dir, 'git push -u origin rohan/test'), null)

    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'state.ts'), 'let leaked = 0\nexport const get = () => leaked\n')
    const deniedCommit = runHook(dir, 'git commit -m "bad"')
    assert.equal(deniedCommit?.hookSpecificOutput?.permissionDecision, 'deny')
    assert.match(deniedCommit?.hookSpecificOutput?.permissionDecisionReason ?? '', /R5 singletons/)

    const deniedPr = runHook(dir, 'gh pr create --base main --title test')
    assert.equal(deniedPr?.hookSpecificOutput?.permissionDecision, 'deny')
    assert.match(deniedPr?.hookSpecificOutput?.permissionDecisionReason ?? '', /R5 singletons/)
  })

  it('.githooks/pre-commit runs for each file that the comment linter checks', () => {
    const [, tier1] = /grep -E '([^']+)'/u.exec(readFileSync(PRE_COMMIT_HOOK, 'utf8'))
    const checked = trackedPaths(REPO_ROOT).filter(isChecked)
    for (const folder of ['scripts', 'renderer']) assert.ok(checked.some((path) => path.startsWith(`apps/desktop/${folder}/berberine-`)))
    assert.deepEqual(checked.filter((path) => !new RegExp(tier1, 'u').test(path)), [])
  })

  it('.githooks/pre-commit skips out-of-scope docs commits and blocks violating Tier-1 commits', () => {
    const dir = makeFixtureRepo()
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim()
    const nm = existsSync(join(REPO_ROOT, 'node_modules')) ? join(REPO_ROOT, 'node_modules') : join(dirname(resolve(REPO_ROOT, common)), 'node_modules')
    symlinkSync(nm, join(dir, 'node_modules'))
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
    mkdirSync(join(dir, 'docs'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'note.md'), '# Note\n')
    execFileSync('git', ['add', 'docs/note.md'], { cwd: dir })
    execFileSync('/bin/sh', [PRE_COMMIT_HOOK], { cwd: dir, encoding: 'utf8' })

    writeFileSync(join(dir, 'berberine', 'demo', 'src', 'state.ts'), 'let leaked = 0\nexport const get = () => leaked\n')
    execFileSync('git', ['add', 'berberine/demo/src/state.ts'], { cwd: dir })
    assert.throws(
      () => execFileSync('/bin/sh', [PRE_COMMIT_HOOK], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
      (err) => err.status === 1 && /R5 singletons/.test(`${err.stdout ?? ''}\n${err.stderr ?? ''}`),
    )
  })
})
