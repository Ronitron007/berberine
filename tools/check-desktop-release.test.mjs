import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verifyStableCandidate } from './check-desktop-release.mjs'

test('checks a stable candidate against its release file and tag', async t => {
  const root = await mkdtemp(join(tmpdir(), 'berberine-release-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'tag.gpgSign=false', ...args], { cwd: root, encoding: 'utf8' }).trim()
  git('init', '--quiet')
  await mkdir(join(root, 'berberine'))
  async function release(version, build) {
    await writeFile(join(root, 'berberine/release.json'), JSON.stringify({ version, build }))
    git('add', 'berberine/release.json')
    git('commit', '-qm', version)
    git('tag', 'berberine-v' + version)
    return { version, build, dirty: false, commit: git('rev-parse', 'HEAD'), sha256: 'a'.repeat(64) }
  }
  const first = await release('0.3.0', 1)
  const next = await release('0.3.1', 2)
  verifyStableCandidate(next, root)
  assert.throws(() => verifyStableCandidate({ ...next, dirty: true }, root), /clean/)
  assert.throws(() => verifyStableCandidate({ ...next, build: 3 }, root), /disagrees/)
  assert.throws(() => verifyStableCandidate({ ...next, version: '0.3.0' }, root), /disagrees/)
  git('tag', '-f', 'berberine-v0.3.1', first.commit)
  assert.throws(() => verifyStableCandidate(next, root), /different commit/)
})
