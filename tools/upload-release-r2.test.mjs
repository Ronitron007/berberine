import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import aws4 from 'aws4'

const script = new URL('./upload-release-r2.mjs', import.meta.url).pathname
const ACCESS_KEY_ID = 'AKIAFIXTUREKEYID0001'
const SECRET_ACCESS_KEY = 'fixture-secret-access-key-do-not-print'
const BUCKET = 'fixture-bucket'

const sha256 = body => createHash('sha256').update(body).digest('hex')

/** Sign the request again with the fixture credentials, over the headers that the client signed. */
function signatureMatches(req) {
  const signedNames = /SignedHeaders=([^,]+)/u.exec(req.headers.authorization ?? '')?.[1].split(';') ?? []
  const headers = Object.fromEntries(signedNames.map(name => [name, req.headers[name]]))
  const again = aws4.sign({ service: 's3', region: 'auto', method: req.method, host: req.headers.host, path: req.url, headers }, { accessKeyId: ACCESS_KEY_ID, secretAccessKey: SECRET_ACCESS_KEY })
  return again.headers.Authorization === req.headers.authorization
}

/**
 * A fake S3 endpoint. `objects` maps a bucket path to { body, sha256 }. `tamper` changes what HEAD reports. The first
 * `drops` puts lose their connection: before the object is stored, or after it with `dropAfterStore`.
 */
async function fakeR2({ objects = new Map(), tamper = {}, drops = 0, dropAfterStore = false } = {}) {
  const requests = []
  let left = drops
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      requests.push({ method: req.method, url: req.url, headers: req.headers })
      const stored = objects.get(req.url)
      if (!signatureMatches(req)) return res.writeHead(403).end('<Error><Code>SignatureDoesNotMatch</Code></Error>')
      if (req.method === 'PUT') {
        if (stored && req.headers['if-none-match'] === '*') return res.writeHead(412).end('<Error><Code>PreconditionFailed</Code></Error>')
        if (createHash('md5').update(body).digest('base64') !== req.headers['content-md5']) return res.writeHead(400).end('<Error><Code>BadDigest</Code></Error>')
        if (left > 0 && !dropAfterStore) { left -= 1; return req.socket.destroy() }
        objects.set(req.url, { body, sha256: req.headers['x-amz-meta-sha256'] })
        if (left > 0) { left -= 1; return req.socket.destroy() }
        return res.writeHead(200).end()
      }
      if (req.method === 'HEAD') {
        if (!stored) return res.writeHead(404).end()
        return res.writeHead(200, {
          'content-length': String(stored.body.length + (tamper.size ?? 0)),
          'x-amz-meta-sha256': tamper.sha256 ?? stored.sha256,
        }).end()
      }
      res.writeHead(405).end()
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { requests, objects, endpoint: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}

function fixtureFiles() {
  const dir = mkdtempSync(join(tmpdir(), 'upload-release-r2-'))
  const dmg = join(dir, 'berberine-0.3.0-mac-arm64.dmg')
  const receipt = join(dir, 'receipt.json')
  writeFileSync(dmg, Buffer.alloc(300_000, 7))
  writeFileSync(receipt, '{"sha256":"fixture"}\n')
  return { dir, dmg, receipt }
}

async function run(endpoint, args, extraEnv = {}) {
  const env = { ...process.env, R2_RETRY_DELAY_MS: '1', ...extraEnv, R2_ENDPOINT: endpoint, R2_ACCESS_KEY_ID: ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY: SECRET_ACCESS_KEY, R2_BUCKET: BUCKET }
  delete env.R2_ACCOUNT_ID
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [script, ...args], { env })
    return { code: 0, stdout, stderr }
  } catch (error) {
    return { code: error.code, stdout: error.stdout, stderr: error.stderr }
  }
}

const PREFIX = 'candidates/0.3.0/b1/7.1/'
const keyUrl = name => `/${BUCKET}/${PREFIX.split('/').filter(Boolean).join('/')}/${name}`

function assertNoSecret(result) {
  for (const value of [ACCESS_KEY_ID, SECRET_ACCESS_KEY]) {
    assert.ok(!result.stdout.includes(value) && !result.stderr.includes(value), 'output leaks a credential')
  }
}

function assertEachPutOnce(requests) {
  const puts = requests.filter(request => request.method === 'PUT').map(request => request.url)
  assert.deepEqual(puts, [...new Set(puts)], 'a put was sent two times')
}

test('puts the image first and the receipt last, create-only and signed, with no ACL', async t => {
  const r2 = await fakeR2()
  const files = fixtureFiles()
  t.after(() => { r2.close(); rmSync(files.dir, { recursive: true }) })
  const result = await run(r2.endpoint, ['--prefix', PREFIX, files.dmg, files.receipt])
  assert.equal(result.code, 0, result.stderr)
  const puts = r2.requests.filter(request => request.method === 'PUT')
  assert.deepEqual(puts.map(put => put.url), [keyUrl('berberine-0.3.0-mac-arm64.dmg'), keyUrl('receipt.json')])
  for (const put of puts) {
    assert.equal(put.headers['if-none-match'], '*')
    assert.match(put.headers.authorization, new RegExp(`^AWS4-HMAC-SHA256 Credential=${ACCESS_KEY_ID}/\\d{8}/auto/s3/aws4_request, SignedHeaders=[^,]*if-none-match[^,]*, Signature=[0-9a-f]{64}$`))
    assert.ok(put.headers['content-md5'])
    assert.equal(Object.keys(put.headers).some(name => name.includes('acl')), false, 'an ACL header was sent')
  }
  assert.equal(r2.objects.get(keyUrl('berberine-0.3.0-mac-arm64.dmg')).sha256, sha256(Buffer.alloc(300_000, 7)))
  assert.deepEqual(result.stdout.trim().split('\n').map(line => JSON.parse(line).result), ['created', 'created'])
  assertEachPutOnce(r2.requests)
  assertNoSecret(result)
})

test('a 412 with the same stored hash continues to the next file', async t => {
  const files = fixtureFiles()
  const body = Buffer.alloc(300_000, 7)
  const r2 = await fakeR2({ objects: new Map([[keyUrl('berberine-0.3.0-mac-arm64.dmg'), { body, sha256: sha256(body) }]]) })
  t.after(() => { r2.close(); rmSync(files.dir, { recursive: true }) })
  const result = await run(r2.endpoint, ['--prefix', PREFIX, files.dmg, files.receipt])
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(result.stdout.trim().split('\n').map(line => JSON.parse(line).result), ['present', 'created'])
  assertEachPutOnce(r2.requests)
})

test('a 412 with another stored hash stops before the receipt', async t => {
  const files = fixtureFiles()
  const other = Buffer.alloc(300_000, 8)
  const r2 = await fakeR2({ objects: new Map([[keyUrl('berberine-0.3.0-mac-arm64.dmg'), { body: other, sha256: sha256(other) }]]) })
  t.after(() => { r2.close(); rmSync(files.dir, { recursive: true }) })
  const result = await run(r2.endpoint, ['--prefix', PREFIX, files.dmg, files.receipt])
  assert.notEqual(result.code, 0)
  assert.match(result.stderr, new RegExp(`${PREFIX}berberine-0\\.3\\.0-mac-arm64\\.dmg: status 412`))
  assert.equal(r2.requests.some(request => request.url === keyUrl('receipt.json')), false)
  assert.equal(r2.objects.get(keyUrl('berberine-0.3.0-mac-arm64.dmg')).body, other, 'the stored object was replaced')
  assertEachPutOnce(r2.requests)
  assertNoSecret(result)
})

for (const [name, tamper, message] of [
  ['size', { size: 1 }, /stored size/],
  ['hash', { sha256: '0'.repeat(64) }, /stored sha256/],
]) {
  test(`a ${name} mismatch on the read back fails`, async t => {
    const r2 = await fakeR2({ tamper })
    const files = fixtureFiles()
    t.after(() => { r2.close(); rmSync(files.dir, { recursive: true }) })
    const result = await run(r2.endpoint, ['--prefix', PREFIX, files.dmg, files.receipt])
    assert.notEqual(result.code, 0)
    assert.match(result.stderr, message)
    assert.match(result.stderr, /berberine-0\.3\.0-mac-arm64\.dmg/)
    assertEachPutOnce(r2.requests)
    assertNoSecret(result)
  })
}

test('another put status fails with the key and the status, and no credential', async t => {
  const server = createServer((req, res) => { req.resume(); req.on('end', () => res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>')) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const files = fixtureFiles()
  t.after(() => { server.close(); rmSync(files.dir, { recursive: true }) })
  const result = await run(`http://127.0.0.1:${server.address().port}`, ['--prefix', PREFIX, files.dmg])
  assert.notEqual(result.code, 0)
  assert.equal(result.stderr.trim(), `r2 PUT ${PREFIX}berberine-0.3.0-mac-arm64.dmg: status 403 AccessDenied`)
  assertNoSecret(result)
})

test('a stalled connection stops the script with an error that names the key', async t => {
  const server = createServer(req => req.resume())
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const files = fixtureFiles()
  t.after(() => { server.closeAllConnections(); server.close(); rmSync(files.dir, { recursive: true }) })
  const started = Date.now()
  const result = await run(`http://127.0.0.1:${server.address().port}`, ['--prefix', PREFIX, files.dmg], { R2_IDLE_TIMEOUT_MS: '300' })
  assert.notEqual(result.code, 0)
  assert.equal(result.stderr.trim(), `r2 PUT ${PREFIX}berberine-0.3.0-mac-arm64.dmg: no data for 300 ms`)
  assert.ok(Date.now() - started < 10_000, 'the script waited past the idle time limit')
  assertNoSecret(result)
})

for (const [name, dropAfterStore, result] of [['before R2 stored the file', false, 'created'], ['after R2 stored the file', true, 'present']]) {
  test(`a connection that drops ${name} starts the file again, and the next file follows`, async t => {
    const r2 = await fakeR2({ drops: 2, dropAfterStore })
    t.after(() => r2.close())
    const files = fixtureFiles()
    const run1 = await run(r2.endpoint, ['--prefix', PREFIX, files.dmg, files.receipt])
    assert.equal(run1.code, 0, run1.stderr)
    const lines = run1.stdout.trim().split('\n').map(line => JSON.parse(line))
    assert.ok(lines.some(line => line.retry === 1), 'no retry line')
    assert.equal(lines.find(line => line.result !== undefined).result, result)
    assert.equal(r2.objects.size, 2)
    assertNoSecret(run1)
  })
}

test('a connection that always drops stops after five tries, before the receipt', async t => {
  const r2 = await fakeR2({ drops: 100 })
  t.after(() => r2.close())
  const files = fixtureFiles()
  const result = await run(r2.endpoint, ['--prefix', PREFIX, files.dmg, files.receipt])
  assert.equal(result.code, 1)
  assert.match(result.stderr, /network error/u)
  assert.equal(r2.requests.filter(request => request.method === 'PUT').length, 5)
  assert.equal(r2.objects.size, 0)
})
