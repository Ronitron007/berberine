import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fetchCandidate } from './fetch-candidate-r2.mjs'

const COMMIT = 'a'.repeat(40)
const NAME = 'berberine-0.3.0-mac-arm64'
const PREFIX = '/fixture-bucket/candidates/0.3.0/b1/7.1/'
const sha256 = body => createHash('sha256').update(body).digest('hex')
const dmg = Buffer.alloc(300_000, 1)
const zip = Buffer.alloc(200_000, 2)
const blockmap = Buffer.alloc(900, 3)
const receipt = {
  version: '0.3.0', build: 1, commit: COMMIT, dirty: false,
  dmg: `${NAME}.dmg`, size: dmg.length, sha256: sha256(dmg),
  zip: { filename: `${NAME}.zip`, size: zip.length, sha256: sha256(zip) },
  blockmap: { filename: `${NAME}.zip.blockmap`, size: blockmap.length, sha256: sha256(blockmap) },
}

async function setup(t, { files = {}, change = {}, drops = 0 } = {}) {
  const objects = {
    'receipt.json': Buffer.from(`${JSON.stringify({ ...receipt, ...change })}\n`),
    [`${NAME}.dmg`]: dmg, [`${NAME}.zip`]: zip, [`${NAME}.zip.blockmap`]: blockmap, ...files,
  }
  let left = drops
  const server = createServer((req, res) => {
    const name = req.url.startsWith(PREFIX) ? req.url.slice(PREFIX.length) : undefined
    const body = name && objects[name]
    if (!body) return res.writeHead(404).end()
    res.writeHead(200, { 'content-length': String(body.length), 'x-amz-meta-sha256': sha256(body) })
    if (name.endsWith('.dmg') && left > 0) {
      left -= 1
      res.write(body.subarray(0, 1000))
      return setTimeout(() => res.destroy(), 20)
    }
    res.end(body)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const out = mkdtempSync(join(tmpdir(), 'fetch-candidate-'))
  t.after(() => { server.close(); rmSync(out, { recursive: true }) })
  const env = { R2_ENDPOINT: `http://127.0.0.1:${server.address().port}`, R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture-bucket', R2_RETRY_DELAY_MS: '1' }
  const fetch = (args = {}) => fetchCandidate({ candidate: '7.1', version: '0.3.0', build: 1, commit: COMMIT, out, env, log: () => {}, ...args })
  return { fetch, objects, out }
}

test('gives the exact files and the receipt of the candidate run', async t => {
  const { fetch, objects } = await setup(t)
  const paths = await fetch()
  assert.deepEqual(Object.keys(paths), ['DMG', 'ZIP', 'BLOCKMAP', 'CANDIDATE_RECEIPT'])
  assert.ok(readFileSync(paths.DMG).equals(dmg))
  assert.ok(readFileSync(paths.ZIP).equals(zip))
  assert.ok(readFileSync(paths.BLOCKMAP).equals(blockmap))
  assert.ok(readFileSync(paths.CANDIDATE_RECEIPT).equals(objects['receipt.json']))
})

for (const name of [`${NAME}.dmg`, `${NAME}.zip`, `${NAME}.zip.blockmap`]) {
  test(`refuses a changed ${name} of the same size`, async t => {
    const size = { [`${NAME}.dmg`]: dmg, [`${NAME}.zip`]: zip, [`${NAME}.zip.blockmap`]: blockmap }[name].length
    const { fetch } = await setup(t, { files: { [name]: Buffer.alloc(size, 9) } })
    await assert.rejects(fetch(), /is not the file that the candidate run checked/)
  })
}

test('refuses a tag on another commit before it downloads an image', async t => {
  const { fetch, out } = await setup(t)
  await assert.rejects(fetch({ commit: 'b'.repeat(40) }), /built commit a{40}, but the tag is at b{40}/)
  assert.equal(existsSync(join(out, `${NAME}.dmg`)), false)
})

test('refuses an unsigned candidate, a candidate with no update file, and an unknown run', async t => {
  await assert.rejects((await setup(t, { change: { dmg: `${NAME}-unsigned.dmg` } })).fetch(), /no signed disk image/)
  await assert.rejects((await setup(t, { change: { zip: undefined } })).fetch(), /no update file/)
  await assert.rejects((await setup(t, { change: { blockmap: undefined } })).fetch(), /has no blockmap/)
  const { fetch } = await setup(t)
  await assert.rejects(fetch({ candidate: '8.1' }), /8\.1\/receipt\.json does not exist/)
  await assert.rejects(fetch({ candidate: '../7.1' }), /such as 32\.1/)
})

test('starts a broken download again', async t => {
  const { fetch } = await setup(t, { drops: 2 })
  assert.ok(readFileSync((await fetch()).DMG).equals(dmg))
})
