/**
 * Minimal AWS SigV4 S3/R2 HTTP client shared by release tools.
 * Error messages name the key and the status, never the endpoint or a credential.
 */
import { createHash } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import aws4 from 'aws4'

const IDLE_TIMEOUT_MS = 120_000
const MAX_GET_BYTES = 2 * 1024 * 1024

export class R2ClientError extends Error {}

export function hashBuffer(buffer) {
  return {
    size: buffer.length,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    md5: createHash('md5').update(buffer).digest('base64'),
  }
}

export function readR2Config(env, label = 'r2') {
  for (const name of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) {
    if (!env[name] && !(name === 'R2_ACCOUNT_ID' && env.R2_ENDPOINT)) throw new R2ClientError(`${label}: ${name} is missing`)
  }
  return {
    endpoint: new URL(env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`),
    bucket: env.R2_BUCKET,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    idleMs: Number(env.R2_IDLE_TIMEOUT_MS) || IDLE_TIMEOUT_MS,
  }
}

export function sendR2Request(config, method, key, headers = {}, body = undefined) {
  const path = `/${[config.bucket, ...key.split('/')].map(encodeURIComponent).join('/')}`
  const signed = aws4.sign({ service: 's3', region: 'auto', method, host: config.endpoint.host, path, headers }, config.credentials)
  const transport = config.endpoint.protocol === 'http:' ? http : https
  return new Promise((resolve, reject) => {
    const fail = error => reject(new R2ClientError(`r2 ${method} ${key}: network error ${error.code ?? 'unknown'}`))
    const request = transport.request({ hostname: config.endpoint.hostname, port: config.endpoint.port || undefined, method, path, headers: signed.headers }, response => {
      const chunks = []
      let total = 0
      response.on('data', chunk => {
        total += chunk.length
        if (total <= MAX_GET_BYTES) chunks.push(chunk)
      })
      response.on('end', () => {
        const buffer = Buffer.concat(chunks)
        const text = buffer.toString('utf8')
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body: buffer,
          text,
          code: /<Code>(\w+)<\/Code>/u.exec(text)?.[1],
        })
      })
    })
    request.on('error', fail)
    request.setTimeout(config.idleMs, () => {
      reject(new R2ClientError(`r2 ${method} ${key}: no data for ${config.idleMs} ms`))
      request.destroy()
    })
    if (body === undefined) return request.end()
    request.end(body)
  })
}

function statusError(method, key, response) {
  return new R2ClientError(`r2 ${method} ${key}: status ${response.status}${response.code ? ` ${response.code}` : ''}`)
}

export async function headR2Object(config, key) {
  const response = await sendR2Request(config, 'HEAD', key)
  if (response.status === 404) return null
  if (response.status !== 200) throw statusError('HEAD', key, response)
  return { size: Number(response.headers['content-length']), sha256: response.headers['x-amz-meta-sha256'] }
}

export async function getR2Text(config, key) {
  const response = await sendR2Request(config, 'GET', key)
  if (response.status === 404) return null
  if (response.status !== 200) throw statusError('GET', key, response)
  return response.text
}

export async function getR2Json(config, key) {
  const text = await getR2Text(config, key)
  if (text === null) return null
  try { return JSON.parse(text) } catch { return null }
}

export async function putR2Object(config, key, content, contentType, { createOnly = false, cacheControl = 'no-store' } = {}) {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
  const digest = hashBuffer(buffer)
  const response = await sendR2Request(config, 'PUT', key, {
    'Content-Length': String(digest.size),
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'Content-MD5': digest.md5,
    ...(createOnly ? { 'If-None-Match': '*' } : {}),
    'x-amz-meta-sha256': digest.sha256,
    'x-amz-content-sha256': 'UNSIGNED-PAYLOAD',
  }, buffer)
  if (response.status !== 200 && !(createOnly && response.status === 412)) {
    throw statusError('PUT', key, response)
  }
  const stored = await headR2Object(config, key)
  if (!stored) throw new R2ClientError(`r2 HEAD ${key}: missing after PUT`)
  if (stored.sha256 !== digest.sha256) {
    throw new R2ClientError(response.status === 412
      ? `r2 PUT ${key}: status 412, and the stored object has another sha256`
      : `r2 HEAD ${key}: the stored sha256 differs from the uploaded object`)
  }
  if (stored.size !== digest.size) {
    throw new R2ClientError(`r2 HEAD ${key}: the stored size ${stored.size} differs from ${digest.size}`)
  }
  return { key, size: digest.size, sha256: digest.sha256, result: response.status === 200 ? (createOnly ? 'created' : 'updated') : 'present' }
}

export async function verifyR2Binary(config, key, expectedSize, expectedSha256) {
  const stored = await headR2Object(config, key)
  if (!stored) throw new R2ClientError(`r2 promote: binary ${key} is missing in R2; upload binaries before promoting`)
  if (stored.size !== expectedSize) throw new R2ClientError(`r2 promote: binary ${key} size ${stored.size} differs from expected ${expectedSize}`)
  if (expectedSha256 && stored.sha256 !== expectedSha256) {
    throw new R2ClientError(`r2 promote: binary ${key} sha256 differs from expected receipt`)
  }
}
