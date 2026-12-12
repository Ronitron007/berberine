import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import aws4 from 'aws4'
import yaml from 'js-yaml'
import { promoteRelease, rollbackRelease } from './promote-release-r2.mjs'

const ACCESS_KEY_ID = 'AKIAFIXTUREKEYID0002'
const SECRET_ACCESS_KEY = 'fixture-promote-secret-do-not-print'
const BUCKET = 'berberine-releases'

const sha256 = buf => createHash('sha256').update(buf).digest('hex')
const sha512b64 = buf => createHash('sha512').update(buf).digest('base64')

function signatureMatches(req) {
  const signedNames = /SignedHeaders=([^,]+)/u.exec(req.headers.authorization ?? '')?.[1].split(';') ?? []
  const headers = Object.fromEntries(signedNames.map(name => [name, req.headers[name]]))
  const again = aws4.sign({ service: 's3', region: 'auto', method: req.method, host: req.headers.host, path: req.url, headers }, { accessKeyId: ACCESS_KEY_ID, secretAccessKey: SECRET_ACCESS_KEY })
  return again.headers.Authorization === req.headers.authorization
}

async function fakeR2(initialObjects = new Map()) {
  const objects = new Map(initialObjects)
  const requests = []
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      requests.push({ method: req.method, url: req.url, headers: req.headers })
      if (!signatureMatches(req)) return res.writeHead(403).end('<Error><Code>SignatureDoesNotMatch</Code></Error>')
      const stored = objects.get(req.url)
      if (req.method === 'PUT') {
        if (stored && req.headers['if-none-match'] === '*') return res.writeHead(412).end('<Error><Code>PreconditionFailed</Code></Error>')
        if (createHash('md5').update(body).digest('base64') !== req.headers['content-md5']) return res.writeHead(400).end('<Error><Code>BadDigest</Code></Error>')
        objects.set(req.url, { body, sha256: req.headers['x-amz-meta-sha256'], contentType: req.headers['content-type'], cacheControl: req.headers['cache-control'] })
        return res.writeHead(200).end()
      }
      if (req.method === 'HEAD') {
        if (!stored) return res.writeHead(404).end()
        return res.writeHead(200, { 'content-length': String(stored.body.length), 'x-amz-meta-sha256': stored.sha256 }).end()
      }
      if (req.method === 'GET') {
        if (!stored) return res.writeHead(404).end()
        return res.writeHead(200, { 'content-length': String(stored.body.length), 'x-amz-meta-sha256': stored.sha256 }).end(stored.body)
      }
      res.writeHead(405).end()
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { requests, objects, endpoint: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}

function r2Path(key) {
  return `/${[BUCKET, ...key.split('/')].map(encodeURIComponent).join('/')}`
}

function seedBinaries(objects, version, build, seedByte) {
  const dmgBytes = Buffer.alloc(1024, seedByte)
  const zipBytes = Buffer.alloc(768, seedByte + 1)
  const dmgName = `berberine-${version}-mac-arm64.dmg`
  const zipName = `berberine-${version}-mac-arm64.zip`
  const prefix = `releases/${version}/b${build}/`
  objects.set(r2Path(`${prefix}${dmgName}`), { body: dmgBytes, sha256: sha256(dmgBytes) })
  objects.set(r2Path(`${prefix}${zipName}`), { body: zipBytes, sha256: sha256(zipBytes) })
  return {
    version,
    build,
    runtimeVersion: '0.2.3-alpha.3',
    commit: `${String(seedByte).padStart(2, '0').repeat(20)}`,
    dirty: false,
    dmg: dmgName,
    size: dmgBytes.length,
    sha256: sha256(dmgBytes),
    sha512: sha512b64(dmgBytes),
    zip: {
      filename: zipName,
      size: zipBytes.length,
      sha256: sha256(zipBytes),
      sha512: sha512b64(zipBytes),
    },
  }
}

test('promotes two releases in order, writes website + updater pointers + audit events, and rolls back cleanly', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'promote-release-r2-'))
  const r2 = await fakeR2()
  t.after(() => { r2.close(); rmSync(dir, { recursive: true }) })
  const env = { R2_ENDPOINT: r2.endpoint, R2_ACCESS_KEY_ID: ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY: SECRET_ACCESS_KEY, R2_BUCKET: BUCKET }

  const receipt1 = seedBinaries(r2.objects, '0.3.1', 1, 1)
  const receipt1Path = join(dir, 'receipt-1.json')
  const changelogPath = join(dir, 'changelog.json')
  const notesPath = join(dir, 'release-notes.md')
  writeFileSync(receipt1Path, JSON.stringify(receipt1))
  writeFileSync(changelogPath, JSON.stringify([
    { version: '0.3.1', date: '2026-12-11', notes: 'First signed release.' },
  ]))

  const logs = []
  const res1 = await promoteRelease({
    receiptPath: receipt1Path,
    changelogPath,
    runId: '1001',
    runAttempt: '1',
    runUrl: 'https://github.com/Ronitron007/deepWidgets/actions/runs/1001',
    actor: 'Ronitron007',
    now: () => '2026-12-11T12:00:00.000Z',
    eventSuffix: () => 'aaaa1111',
    writeReleaseNotesPath: notesPath,
    env,
    log: line => logs.push(line),
  })

  // Verify berberine-site LatestManifest compatibility + traceability fields.
  const latest1 = JSON.parse(r2.objects.get(r2Path('updates/latest.json')).body.toString('utf8'))
  assert.equal(latest1.version, '0.3.1')
  assert.equal(latest1.build, 1)
  assert.equal(latest1.url, 'https://dl.berberine.app/releases/0.3.1/b1/berberine-0.3.1-mac-arm64.dmg')
  assert.equal(latest1.sha512, receipt1.sha512)
  assert.equal(latest1.sha256, receipt1.sha256)
  assert.equal(latest1.size, receipt1.size)
  assert.equal(latest1.released_at, '2026-12-11T12:00:00.000Z')
  assert.equal(latest1.live, undefined)
  assert.equal(latest1.commit, receipt1.commit)

  // Verify electron-updater stable-mac.yml and latest-mac.yml have absolute URLs and zip checksum.
  const stableYml = yaml.load(r2.objects.get(r2Path('updates/stable-mac.yml')).body.toString('utf8'))
  const latestYml = yaml.load(r2.objects.get(r2Path('updates/latest-mac.yml')).body.toString('utf8'))
  assert.deepEqual(stableYml, latestYml)
  assert.equal(stableYml.version, '0.3.1')
  assert.equal(stableYml.files[0].url, 'https://dl.berberine.app/releases/0.3.1/b1/berberine-0.3.1-mac-arm64.zip')
  assert.equal(stableYml.files[0].sha512, receipt1.zip.sha512)
  assert.equal(stableYml.files[0].size, receipt1.zip.size)
  assert.equal(stableYml.path, stableYml.files[0].url)

  // Verify archived immutable copies exist under releases/0.3.1/b1/.
  assert.ok(r2.objects.has(r2Path('releases/0.3.1/b1/stable-mac.yml')))
  assert.ok(r2.objects.has(r2Path('releases/0.3.1/b1/latest.json')))

  // Verify immutable audit event.
  const event1 = JSON.parse(r2.objects.get(r2Path(res1.event_key)).body.toString('utf8'))
  assert.equal(event1.action, 'promote')
  assert.equal(event1.from, null)
  assert.equal(event1.to.version, '0.3.1')
  assert.equal(event1.actor, 'Ronitron007')
  assert.equal(event1.run_id, '1001')

  // Verify generated GitHub Release notes contain changelog + hashes + event key.
  const releaseNotes = readFileSync(notesPath, 'utf8')
  assert.match(releaseNotes, /First signed release\./)
  assert.match(releaseNotes, new RegExp(receipt1.sha256))
  assert.match(releaseNotes, new RegExp(res1.event_key))

  // Promote 0.3.2 build 1 (staged with live: false first, then live).
  const receipt2 = seedBinaries(r2.objects, '0.3.2', 1, 2)
  const receipt2Path = join(dir, 'receipt-2.json')
  writeFileSync(receipt2Path, JSON.stringify(receipt2))
  writeFileSync(changelogPath, JSON.stringify([
    { version: '0.3.2', date: '2026-12-12', notes: 'Bug fixes and speedups.' },
    { version: '0.3.1', date: '2026-12-11', notes: 'First signed release.' },
  ]))

  const res2 = await promoteRelease({
    receiptPath: receipt2Path,
    changelogPath,
    stage: true,
    now: () => '2026-12-12T12:00:00.000Z',
    eventSuffix: () => 'bbbb2222',
    env,
    log: () => {},
  })
  const latest2 = JSON.parse(r2.objects.get(r2Path('updates/latest.json')).body.toString('utf8'))
  assert.equal(latest2.version, '0.3.2')
  assert.equal(latest2.live, false)

  const releasesList = JSON.parse(r2.objects.get(r2Path('updates/releases.json')).body.toString('utf8'))
  assert.deepEqual(releasesList.map(r => r.version), ['0.3.2', '0.3.1'])

  const event2 = JSON.parse(r2.objects.get(r2Path(res2.event_key)).body.toString('utf8'))
  assert.equal(event2.from.version, '0.3.1')
  assert.equal(event2.to.version, '0.3.2')
  assert.equal(event2.live, false)

  // Roll back to 0.3.1 b1 and verify pointers + audit event.
  const rb = await rollbackRelease({
    version: '0.3.1',
    build: 1,
    reason: 'regression in 0.3.2',
    actor: 'Ronitron007',
    now: () => '2026-12-12T13:00:00.000Z',
    eventSuffix: () => 'cccc3333',
    env,
    log: () => {},
  })
  const rolledLatest = JSON.parse(r2.objects.get(r2Path('updates/latest.json')).body.toString('utf8'))
  assert.equal(rolledLatest.version, '0.3.1')
  assert.equal(rolledLatest.url, 'https://dl.berberine.app/releases/0.3.1/b1/berberine-0.3.1-mac-arm64.dmg')
  const rolledFeed = yaml.load(r2.objects.get(r2Path('updates/stable-mac.yml')).body.toString('utf8'))
  assert.equal(rolledFeed.version, '0.3.1')

  const rbEvent = JSON.parse(r2.objects.get(r2Path(rb.event_key)).body.toString('utf8'))
  assert.equal(rbEvent.action, 'rollback')
  assert.equal(rbEvent.from.version, '0.3.2')
  assert.equal(rbEvent.to.version, '0.3.1')
  assert.equal(rbEvent.reason, 'regression in 0.3.2')

  // Verify no secret ever appears in logs.
  for (const line of logs) {
    assert.ok(!line.includes(ACCESS_KEY_ID) && !line.includes(SECRET_ACCESS_KEY))
  }
})

test('refuses to promote when a binary is missing in R2 or changelog entry is missing', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'promote-release-r2-fail-'))
  const r2 = await fakeR2()
  t.after(() => { r2.close(); rmSync(dir, { recursive: true }) })
  const env = { R2_ENDPOINT: r2.endpoint, R2_ACCESS_KEY_ID: ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY: SECRET_ACCESS_KEY, R2_BUCKET: BUCKET }

  const receipt = seedBinaries(r2.objects, '0.3.1', 1, 5)
  const receiptPath = join(dir, 'receipt.json')
  const changelogPath = join(dir, 'changelog.json')
  writeFileSync(receiptPath, JSON.stringify(receipt))
  writeFileSync(changelogPath, JSON.stringify([{ version: '0.3.0', date: '2026-12-01', notes: 'Older.' }]))

  await assert.rejects(
    () => promoteRelease({ receiptPath, changelogPath, env, log: () => {} }),
    /no entry for version 0\.3\.1/,
  )

  writeFileSync(changelogPath, JSON.stringify([{ version: '0.3.1', date: '2026-12-11', notes: 'Current.' }]))
  r2.objects.delete(r2Path('releases/0.3.1/b1/berberine-0.3.1-mac-arm64.zip'))
  await assert.rejects(
    () => promoteRelease({ receiptPath, changelogPath, env, log: () => {} }),
    /missing in R2/,
  )
})
