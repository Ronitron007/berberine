/**
 * Put release files in Cloudflare R2 under one key prefix, create-only (spec `packaged_app.release_build.r2`).
 *
 * Usage: node tools/upload-release-r2.mjs --prefix <prefix/> <file>...
 * Environment: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET. R2_ENDPOINT replaces the account endpoint.
 * R2_IDLE_TIMEOUT_MS sets the idle time limit of each request (default 120000).
 *
 * The files go in the given order. Each put sends `If-None-Match: *`, so R2 never replaces an object.
 * On 412 the stored `x-amz-meta-sha256` decides: the same hash continues, another hash stops.
 * After each put, a HeadObject must give the same size and hash.
 * A network error, no data in either direction for the idle time limit, or a 5xx status starts the file again, up to
 * MAX_TRIES times. This is safe, because a put creates or gives 412: when the first put did land, the hash shows it.
 * Any other status stops the script at once. The last error names the key.
 * R2_RETRY_DELAY_MS sets the first wait between tries (default 5000). Each next wait is two times longer.
 * Error messages name the key and the status, never the endpoint or a credential.
 */
import { createHash } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import aws4 from 'aws4'

const IDLE_TIMEOUT_MS = 120_000
const MAX_TRIES = 5
const RETRY_DELAY_MS = 5_000
const CONTENT_TYPES = {
  '.dmg': 'application/x-apple-diskimage',
  '.zip': 'application/zip',
  '.blockmap': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
}
const DOWNLOAD_EXTENSIONS = new Set(['.dmg', '.zip', '.blockmap'])

class UploadError extends Error {}
/** An error that another try can pass: the connection or the server, not the file. */
class PassingError extends UploadError {}

async function fingerprint(path) {
  const sha256 = createHash('sha256')
  const md5 = createHash('md5')
  let size = 0
  for await (const chunk of createReadStream(path)) {
    sha256.update(chunk)
    md5.update(chunk)
    size += chunk.length
  }
  return { size, sha256: sha256.digest('hex'), md5: md5.digest('base64') }
}

function readConfig(env) {
  for (const name of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) {
    if (!env[name] && !(name === 'R2_ACCOUNT_ID' && env.R2_ENDPOINT)) throw new UploadError(`r2 upload: ${name} is missing`)
  }
  return {
    endpoint: new URL(env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`),
    bucket: env.R2_BUCKET,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    idleMs: Number(env.R2_IDLE_TIMEOUT_MS) || IDLE_TIMEOUT_MS,
    retryMs: Number(env.R2_RETRY_DELAY_MS) || RETRY_DELAY_MS,
  }
}

/** Send one signed request. `body` is a file path to stream, or undefined. */
function send(config, method, key, headers, body) {
  const path = `/${[config.bucket, ...key.split('/')].map(encodeURIComponent).join('/')}`
  const signed = aws4.sign({ service: 's3', region: 'auto', method, host: config.endpoint.host, path, headers }, config.credentials)
  const transport = config.endpoint.protocol === 'http:' ? http : https
  return new Promise((resolve, reject) => {
    const fail = error => reject(new PassingError(`r2 ${method} ${key}: network error ${error.code ?? 'unknown'}`))
    const request = transport.request({ hostname: config.endpoint.hostname, port: config.endpoint.port || undefined, method, path, headers: signed.headers }, response => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { if (text.length < 4096) text += chunk })
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, code: /<Code>(\w+)<\/Code>/u.exec(text)?.[1] }))
    })
    request.on('error', fail)
    request.setTimeout(config.idleMs, () => {
      reject(new PassingError(`r2 ${method} ${key}: no data for ${config.idleMs} ms`))
      request.destroy()
    })
    if (body === undefined) return request.end()
    const stream = createReadStream(body)
    stream.on('error', fail)
    request.on('close', () => stream.destroy())
    stream.pipe(request)
  })
}

function statusError(method, key, response) {
  const Kind = response.status >= 500 ? PassingError : UploadError
  return new Kind(`r2 ${method} ${key}: status ${response.status}${response.code ? ` ${response.code}` : ''}`)
}

async function head(config, key) {
  const response = await send(config, 'HEAD', key, {})
  if (response.status !== 200) throw statusError('HEAD', key, response)
  return { size: Number(response.headers['content-length']), sha256: response.headers['x-amz-meta-sha256'] }
}

async function putOne(config, file) {
  const now = await fingerprint(file.path)
  if (now.size !== file.size || now.sha256 !== file.sha256) throw new UploadError(`r2 PUT ${file.key}: the file changed after the first hash`)
  const extension = file.key.slice(file.key.lastIndexOf('.'))
  const response = await send(config, 'PUT', file.key, {
    'Content-Length': String(file.size),
    'Content-Type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
    ...(DOWNLOAD_EXTENSIONS.has(extension) ? { 'Content-Disposition': `attachment; filename="${basename(file.path)}"` } : {}),
    'Content-MD5': file.md5,
    'If-None-Match': '*',
    'x-amz-meta-sha256': file.sha256,
    'x-amz-content-sha256': 'UNSIGNED-PAYLOAD',
  }, file.path)
  if (response.status !== 200 && response.status !== 412) throw statusError('PUT', file.key, response)
  const stored = await head(config, file.key)
  if (stored.sha256 !== file.sha256) {
    throw new UploadError(response.status === 412
      ? `r2 PUT ${file.key}: status 412, and the stored object has another sha256`
      : `r2 HEAD ${file.key}: the stored sha256 differs from the file`)
  }
  if (stored.size !== file.size) throw new UploadError(`r2 HEAD ${file.key}: the stored size ${stored.size} differs from the file size ${file.size}`)
  return response.status === 200 ? 'created' : 'present'
}

/** Put one file, and start it again after a passing error. */
async function putWithRetry(config, file, log) {
  for (let tries = 1; ; tries += 1) {
    try {
      return await putOne(config, file)
    } catch (error) {
      if (!(error instanceof PassingError) || tries === MAX_TRIES) throw error
      const waitMs = config.retryMs * 2 ** (tries - 1)
      log(JSON.stringify({ key: file.key, retry: tries, waitMs, error: error.message }))
      await new Promise(resolve => setTimeout(resolve, waitMs))
    }
  }
}

/** Put each file under `prefix` in order. Print one JSON line for each file. Stop at the first failure. */
export async function uploadRelease({ prefix, paths, env = process.env, log = line => console.log(line) }) {
  if (!/^(?:[\w.-]+\/)+$/u.test(prefix)) throw new UploadError('r2 upload: --prefix must be key folders that end with /')
  if (paths.length === 0) throw new UploadError('r2 upload: give at least one file')
  const config = readConfig(env)
  const files = []
  for (const path of paths) {
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new UploadError(`r2 upload: ${path} is not a file`)
    files.push({ path, key: `${prefix}${basename(path)}`, ...await fingerprint(path) })
  }
  if (new Set(files.map(file => file.key)).size !== files.length) throw new UploadError('r2 upload: two files have the same name')
  for (const file of files) {
    const result = await putWithRetry(config, file, log)
    log(JSON.stringify({ key: file.key, size: file.size, sha256: file.sha256, result }))
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ options: { prefix: { type: 'string' } }, allowPositionals: true })
    await uploadRelease({ prefix: values.prefix ?? '', paths: positionals })
  } catch (error) {
    console.error(error instanceof UploadError ? error.message : `r2 upload: ${error.code ?? error.name}`)
    process.exitCode = 1
  }
}
