import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { basename, join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import aws4 from 'aws4'
import { getR2Text, headR2Object, R2ClientError, readR2Config } from './r2-s3-client.mjs'

const MAX_TRIES = 5
const RETRY_DELAY_MS = 5_000

class FetchError extends Error {}
class PassingError extends FetchError {}

function open(config, key) {
  const path = `/${[config.bucket, ...key.split('/')].map(encodeURIComponent).join('/')}`
  const signed = aws4.sign({ service: 's3', region: 'auto', method: 'GET', host: config.endpoint.host, path }, config.credentials)
  const transport = config.endpoint.protocol === 'http:' ? http : https
  return new Promise((resolvePromise, reject) => {
    const request = transport.get({ hostname: config.endpoint.hostname, port: config.endpoint.port || undefined, path, headers: signed.headers }, resolvePromise)
    request.on('error', error => reject(new PassingError(`r2 GET ${key}: network error ${error.code ?? 'unknown'}`)))
    request.setTimeout(config.idleMs, () => request.destroy(new Error('idle')))
  })
}

async function downloadOnce(config, key, path) {
  const response = await open(config, key)
  if (response.statusCode !== 200) {
    response.resume()
    const Kind = response.statusCode >= 500 ? PassingError : FetchError
    throw new Kind(`r2 GET ${key}: status ${response.statusCode}`)
  }
  const sha256 = createHash('sha256')
  let size = 0
  const meter = new Transform({
    transform(chunk, _encoding, done) {
      sha256.update(chunk)
      size += chunk.length
      done(null, chunk)
    },
  })
  try {
    await pipeline(response, meter, createWriteStream(path))
  } catch (error) {
    throw new PassingError(`r2 GET ${key}: the download broke off (${error.code ?? error.message})`)
  }
  return { size, sha256: sha256.digest('hex') }
}

async function download(config, key, path, expected, { retryMs, log }) {
  for (let tries = 1; ; tries += 1) {
    try {
      const got = await downloadOnce(config, key, path)
      if (got.size !== expected.size || got.sha256 !== expected.sha256) {
        throw new FetchError(`candidate: ${key} is not the file that the candidate run checked`)
      }
      log(JSON.stringify({ key, ...got }))
      return
    } catch (error) {
      if (!(error instanceof PassingError) || tries === MAX_TRIES) throw error
      const waitMs = retryMs * 2 ** (tries - 1)
      log(JSON.stringify({ key, retry: tries, waitMs, error: error.message }))
      await new Promise(done => setTimeout(done, waitMs))
    }
  }
}

function parseReceipt(text, key) {
  let receipt
  try { receipt = JSON.parse(text) } catch { throw new FetchError(`candidate: ${key} is not JSON`) }
  if (!receipt || typeof receipt !== 'object') throw new FetchError(`candidate: ${key} is not a receipt`)
  return receipt
}

export async function fetchCandidate({ candidate, version, build, commit, out, env = process.env, log = line => console.error(line) }) {
  if (!/^\d+\.\d+$/u.test(candidate)) throw new FetchError('candidate: give the run number and the attempt, such as 32.1')
  const config = readR2Config(env, 'candidate')
  const options = { retryMs: Number(env.R2_RETRY_DELAY_MS) || RETRY_DELAY_MS, log }
  const prefix = `candidates/${version}/b${build}/${candidate}/`
  const receiptKey = `${prefix}receipt.json`
  const text = await getR2Text(config, receiptKey)
  if (text === null) throw new FetchError(`candidate: ${receiptKey} does not exist. Is ${version} build ${build} the version of that run?`)
  const receipt = parseReceipt(text, receiptKey)
  if (receipt.commit !== commit) {
    throw new FetchError(`candidate: run ${candidate} built commit ${receipt.commit}, but the tag is at ${commit}. Put the tag on the commit of the candidate.`)
  }
  const base = `berberine-${version}-mac-arm64`
  if (receipt.dmg !== `${base}.dmg`) throw new FetchError(`candidate: run ${candidate} has no signed disk image ${base}.dmg`)
  if (receipt.zip?.filename !== `${base}.zip`) throw new FetchError(`candidate: run ${candidate} has no update file ${base}.zip`)
  const blockmapKey = `${prefix}${base}.zip.blockmap`
  const blockmap = await headR2Object(config, blockmapKey)
  if (blockmap === null) throw new FetchError(`candidate: ${blockmapKey} does not exist`)

  mkdirSync(out, { recursive: true })
  const files = {
    DMG: { key: `${prefix}${receipt.dmg}`, expected: receipt },
    ZIP: { key: `${prefix}${receipt.zip.filename}`, expected: receipt.zip },
    BLOCKMAP: { key: blockmapKey, expected: blockmap },
  }
  const paths = {}
  for (const [name, { key, expected }] of Object.entries(files)) {
    paths[name] = join(out, basename(key))
    await download(config, key, paths[name], expected, options)
  }
  paths.CANDIDATE_RECEIPT = join(out, 'candidate-receipt.json')
  writeFileSync(paths.CANDIDATE_RECEIPT, text)
  return paths
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: { candidate: { type: 'string' }, out: { type: 'string' } } })
    if (!values.candidate || !values.out) throw new FetchError('usage: --candidate RUN.ATTEMPT --out FOLDER')
    const root = fileURLToPath(new URL('../', import.meta.url))
    const { version, build } = JSON.parse(readFileSync(join(root, 'berberine/release.json'), 'utf8'))
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
    const paths = await fetchCandidate({ candidate: values.candidate, version, build, commit, out: resolve(values.out) })
    for (const [name, path] of Object.entries(paths)) console.log(`${name}=${path}`)
  } catch (error) {
    console.error(error instanceof FetchError || error instanceof R2ClientError ? error.message : `candidate: ${error.code ?? error.name}`)
    process.exitCode = 1
  }
}
