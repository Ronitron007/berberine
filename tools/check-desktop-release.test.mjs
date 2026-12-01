import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verifyPublication } from './check-desktop-release.mjs'

test('checks release order, tag ownership and identical published bytes', async t => {
  const root = await mkdtemp(join(tmpdir(), 'deepwidgets-release-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'tag.gpgSign=false', ...args], { cwd: root, encoding: 'utf8' }).trim()
  git('init', '--quiet')
  await mkdir(join(root, 'deepwidgets'))
  async function release(version, build) {
    await writeFile(join(root, 'deepwidgets/release.json'), JSON.stringify({ version, build }))
    git('add', 'deepwidgets/release.json')
    git('commit', '-qm', version)
    git('tag', 'deepwidgets-v' + version)
    return { version, build, dirty: false, commit: git('rev-parse', 'HEAD'), sha256: 'a'.repeat(64) }
  }
  const first = await release('0.3.0', 1)
  const next = await release('0.3.1', 2)
  verifyPublication(first, [], root)
  verifyPublication(next, [first], root)
  verifyPublication(first, [first, next], root)
  assert.throws(() => verifyPublication(next, undefined, root), /history/)
  assert.throws(() => verifyPublication({ ...next, dirty: true }, [], root), /clean/)
  assert.throws(() => verifyPublication({ ...next, build: 3 }, [], root), /disagrees/)
  assert.throws(() => verifyPublication({ ...next, sha256: 'b'.repeat(64) }, [next], root), /conflicting/)
  assert.throws(() => verifyPublication(first, [next], root), /advance/)
  const reused = await release('0.3.2', 2)
  assert.throws(() => verifyPublication(reused, [next], root), /advance/)
  git('tag', '-f', 'deepwidgets-v0.3.2', next.commit)
  assert.throws(() => verifyPublication(reused, [], root), /different commit/)
})
