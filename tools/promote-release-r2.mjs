/**
 * Promote an already-uploaded release in Cloudflare R2 to live pointers (`updates/`) and record an immutable audit event,
 * or roll back `updates/` to an earlier archived build under `releases/<version>/b<build>/`.
 *
 * Usage (promote):
 *   node tools/promote-release-r2.mjs --receipt <file> --changelog <file> [--origin https://dl.berberine.app]
 *     [--stage] [--run-id <id>] [--run-attempt <n>] [--run-url <url>] [--actor <name>] [--write-release-notes <file>]
 *
 * Usage (rollback):
 *   node tools/promote-release-r2.mjs --rollback --version <semver> --build <int> [--reason <text>] [--actor <name>]
 */
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import yaml from 'js-yaml'
import { parseChangelogEntries } from './check-desktop-release.mjs'
import { getR2Json, getR2Text, putR2Object, R2ClientError, readR2Config, verifyR2Binary } from './r2-s3-client.mjs'

const DEFAULT_ORIGIN = 'https://dl.berberine.app'
const UPDATES_LATEST_JSON = 'updates/latest.json'
const UPDATES_RELEASES_JSON = 'updates/releases.json'
const UPDATES_STABLE_YML = 'updates/stable-mac.yml'
const UPDATES_LATEST_YML = 'updates/latest-mac.yml'
const JSON_TYPE = 'application/json; charset=utf-8'
const YAML_TYPE = 'text/yaml; charset=utf-8'
const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable'

class PromoteError extends Error {}

function normalizeOrigin(raw) {
  let parsed
  try { parsed = new URL(raw || DEFAULT_ORIGIN) }
  catch { throw new PromoteError(`r2 promote: invalid --origin ${JSON.stringify(raw)}`) }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== ''
    || parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    throw new PromoteError('r2 promote: --origin must be an HTTPS origin without path, credentials, query, or fragment')
  }
  return parsed.origin
}

function validateReceipt(receipt) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) throw new PromoteError('r2 promote: receipt must be a JSON object')
  for (const field of ['version', 'commit', 'dmg', 'sha256', 'sha512']) {
    if (typeof receipt[field] !== 'string' || receipt[field].trim() === '') throw new PromoteError(`r2 promote: receipt.${field} is missing`)
  }
  if (!Number.isInteger(receipt.build) || receipt.build <= 0) throw new PromoteError('r2 promote: receipt.build must be a positive integer')
  if (!Number.isInteger(receipt.size) || receipt.size <= 0) throw new PromoteError('r2 promote: receipt.size must be a positive integer')
  if (receipt.dirty !== false) throw new PromoteError('r2 promote: receipt.dirty must be false')
  if (!receipt.zip || typeof receipt.zip !== 'object') throw new PromoteError('r2 promote: receipt.zip is required for auto-updates')
  for (const field of ['filename', 'sha256', 'sha512']) {
    if (typeof receipt.zip[field] !== 'string' || receipt.zip[field].trim() === '') throw new PromoteError(`r2 promote: receipt.zip.${field} is missing`)
  }
  if (!Number.isInteger(receipt.zip.size) || receipt.zip.size <= 0) throw new PromoteError('r2 promote: receipt.zip.size must be a positive integer')
  return receipt
}

/** Format `stable-mac.yml` / `latest-mac.yml` for electron-updater's GenericProvider with absolute R2 URLs. */
export function buildMacUpdateFeedYaml({ version, zipUrl, zipSha512, zipSize, releasedAt }) {
  return yaml.dump({
    version,
    files: [{ url: zipUrl, sha512: zipSha512, size: zipSize }],
    path: zipUrl,
    sha512: zipSha512,
    releaseDate: releasedAt,
  }, { lineWidth: -1, noRefs: true })
}

/** Merge the newly promoted release with existing `updates/releases.json` entries, newest first. */
export function mergeReleasesList(existing, currentEntry) {
  const retained = Array.isArray(existing)
    ? existing.filter(item => item && typeof item === 'object' && item.version !== currentEntry.version)
    : []
  return [currentEntry, ...retained]
}

/** Render a concise Markdown body for the lightweight GitHub Release record. */
export function formatGitHubReleaseNotes({ manifest, receipt, eventKey }) {
  return [
    `## What's changed`, '', manifest.notes, '',
    '## Download', '',
    `- **Latest installer (always current):** https://berberine.app/download`,
    `- **Direct immutable DMG:** ${manifest.url}`,
    `- **Auto-update ZIP:** ${manifest.zip_url}`, '',
    '## Traceability & verification', '',
    '| Field | Value |', '|---|---|',
    `| Version | \`${manifest.version}\` (build \`${manifest.build}\`) |`,
    `| Commit | \`${manifest.commit}\` |`,
    `| Runtime version | \`${receipt.runtimeVersion ?? 'unknown'}\` |`,
    `| DMG size | \`${manifest.size}\` bytes |`,
    `| DMG SHA-256 | \`${manifest.sha256}\` |`,
    `| DMG SHA-512 (base64) | \`${manifest.sha512}\` |`,
    `| ZIP SHA-256 | \`${receipt.zip.sha256}\` |`,
    `| ZIP SHA-512 (base64) | \`${manifest.zip_sha512}\` |`,
    `| R2 audit event | \`${eventKey}\` |`,
    ...(manifest.run_url ? [`| Build run | ${manifest.run_url} |`] : []), '',
  ].join('\n')
}

function summarizePointer(parsed) {
  if (!parsed || typeof parsed !== 'object') return null
  return {
    version: typeof parsed.version === 'string' ? parsed.version : null,
    build: typeof parsed.build === 'number' ? parsed.build : null,
    commit: typeof parsed.commit === 'string' ? parsed.commit : null,
    url: typeof parsed.url === 'string' ? parsed.url : null,
    sha256: typeof parsed.sha256 === 'string' ? parsed.sha256 : null,
  }
}

function eventTimestamp(iso) {
  return iso.replace(/[-:]/gu, '').replace(/\.\d{3}Z$/u, 'Z')
}

function r2KeyFromUrl(url, origin) {
  const prefix = `${origin}/`
  return typeof url === 'string' && url.startsWith(prefix) ? url.slice(prefix.length) : null
}

function buildManifest(receipt, changelogEntry, { origin, releasePrefix, releasedAt, stage, runId, runAttempt, runUrl }) {
  return {
    version: receipt.version,
    build: receipt.build,
    url: `${origin}/${releasePrefix}${receipt.dmg}`,
    sha512: receipt.sha512,
    sha256: receipt.sha256,
    size: receipt.size,
    released_at: releasedAt,
    date: changelogEntry.date,
    commit: receipt.commit,
    tag: `berberine-v${receipt.version}`,
    notes: changelogEntry.notes,
    zip_url: `${origin}/${releasePrefix}${receipt.zip.filename}`,
    zip_sha512: receipt.zip.sha512,
    zip_sha256: receipt.zip.sha256,
    zip_size: receipt.zip.size,
    ...(stage ? { live: false } : {}),
    ...(runId ? { run_id: String(runId) } : {}),
    ...(runAttempt ? { run_attempt: String(runAttempt) } : {}),
    ...(runUrl ? { run_url: runUrl } : {}),
  }
}

function toReleaseListEntry(manifest) {
  return {
    version: manifest.version,
    build: manifest.build,
    date: manifest.date,
    released_at: manifest.released_at,
    notes: manifest.notes,
    url: manifest.url,
    sha256: manifest.sha256,
    sha512: manifest.sha512,
    size: manifest.size,
    commit: manifest.commit,
    tag: manifest.tag,
    ...(manifest.run_url ? { run_url: manifest.run_url } : {}),
  }
}

async function writePromotionObjects(config, { releasePrefix, feedYaml, latestJson, releasesJson, eventKey, eventRecord }) {
  return [
    await putR2Object(config, `${releasePrefix}stable-mac.yml`, feedYaml, YAML_TYPE, { createOnly: true, cacheControl: IMMUTABLE_CACHE }),
    await putR2Object(config, `${releasePrefix}latest.json`, latestJson, JSON_TYPE, { createOnly: true, cacheControl: IMMUTABLE_CACHE }),
    await putR2Object(config, UPDATES_STABLE_YML, feedYaml, YAML_TYPE),
    await putR2Object(config, UPDATES_LATEST_YML, feedYaml, YAML_TYPE),
    await putR2Object(config, UPDATES_LATEST_JSON, latestJson, JSON_TYPE),
    await putR2Object(config, UPDATES_RELEASES_JSON, releasesJson, JSON_TYPE),
    await putR2Object(config, eventKey, `${JSON.stringify(eventRecord, null, 2)}\n`, JSON_TYPE, { createOnly: true, cacheControl: IMMUTABLE_CACHE }),
  ]
}

/** Promote a verified release build in R2 and write immutable archive + audit records. */
export async function promoteRelease({
  receiptPath, changelogPath, origin = DEFAULT_ORIGIN, stage = false,
  runId = undefined, runAttempt = undefined, runUrl = undefined, actor = undefined,
  now = () => new Date().toISOString(), eventSuffix = () => randomBytes(4).toString('hex'),
  writeReleaseNotesPath = undefined, env = process.env, log = line => console.log(line),
}) {
  const config = readR2Config(env, 'r2 promote')
  const normalizedOrigin = normalizeOrigin(origin)
  const receipt = validateReceipt(JSON.parse(readFileSync(receiptPath, 'utf8')))
  const changelogEntry = parseChangelogEntries(readFileSync(changelogPath, 'utf8'), changelogPath)
    .find(entry => entry.version === receipt.version)
  if (!changelogEntry) throw new PromoteError(`r2 promote: ${changelogPath} has no entry for version ${receipt.version}`)

  const releasePrefix = `releases/${receipt.version}/b${receipt.build}/`
  await verifyR2Binary(config, `${releasePrefix}${receipt.dmg}`, receipt.size, receipt.sha256)
  await verifyR2Binary(config, `${releasePrefix}${receipt.zip.filename}`, receipt.zip.size, receipt.zip.sha256)

  const releasedAt = now()
  const manifest = buildManifest(receipt, changelogEntry, { origin: normalizedOrigin, releasePrefix, releasedAt, stage, runId, runAttempt, runUrl })
  const feedYaml = buildMacUpdateFeedYaml({
    version: receipt.version, zipUrl: manifest.zip_url, zipSha512: manifest.zip_sha512, zipSize: manifest.zip_size, releasedAt,
  })
  const previousLatest = await getR2Json(config, UPDATES_LATEST_JSON)
  const previousReleases = await getR2Json(config, UPDATES_RELEASES_JSON)
  const releasesJson = `${JSON.stringify(mergeReleasesList(previousReleases, toReleaseListEntry(manifest)), null, 2)}\n`
  const latestJson = `${JSON.stringify(manifest, null, 2)}\n`
  const eventKey = `updates/events/${eventTimestamp(releasedAt)}-promote-${receipt.version}-b${receipt.build}-${eventSuffix()}.json`
  const eventRecord = {
    schemaVersion: 1, action: 'promote', at: releasedAt, live: !stage,
    from: summarizePointer(previousLatest), to: summarizePointer(manifest),
    ...(actor ? { actor } : {}), ...(runId ? { run_id: String(runId) } : {}),
    ...(runAttempt ? { run_attempt: String(runAttempt) } : {}), ...(runUrl ? { run_url: runUrl } : {}),
  }

  const objects = await writePromotionObjects(config, { releasePrefix, feedYaml, latestJson, releasesJson, eventKey, eventRecord })
  if (writeReleaseNotesPath) writeFileSync(writeReleaseNotesPath, formatGitHubReleaseNotes({ manifest, receipt, eventKey }), 'utf8')

  const summary = {
    action: 'promote', version: manifest.version, build: manifest.build, live: !stage,
    url: manifest.url, zip_url: manifest.zip_url, event_key: eventKey, objects,
  }
  log(JSON.stringify(summary))
  return summary
}

/** Roll back live `updates/` pointers to an already-archived immutable build and append an audit event. */
export async function rollbackRelease({
  version, build, origin = DEFAULT_ORIGIN, reason = undefined, actor = undefined,
  now = () => new Date().toISOString(), eventSuffix = () => randomBytes(4).toString('hex'),
  env = process.env, log = line => console.log(line),
}) {
  if (!version || typeof version !== 'string') throw new PromoteError('r2 rollback: --version is required')
  const buildNumber = Number(build)
  if (!Number.isInteger(buildNumber) || buildNumber <= 0) throw new PromoteError('r2 rollback: --build must be a positive integer')

  const config = readR2Config(env, 'r2 rollback')
  const normalizedOrigin = normalizeOrigin(origin)
  const releasePrefix = `releases/${version}/b${buildNumber}/`
  const archivedManifestText = await getR2Text(config, `${releasePrefix}latest.json`)
  if (archivedManifestText === null) throw new PromoteError(`r2 rollback: missing archived ${releasePrefix}latest.json`)
  const archivedFeedText = await getR2Text(config, `${releasePrefix}stable-mac.yml`)
  if (archivedFeedText === null) throw new PromoteError(`r2 rollback: missing archived ${releasePrefix}stable-mac.yml`)

  const targetManifest = JSON.parse(archivedManifestText)
  const dmgKey = r2KeyFromUrl(targetManifest.url, normalizedOrigin)
  const zipKey = r2KeyFromUrl(targetManifest.zip_url, normalizedOrigin)
  if (!dmgKey || !zipKey) throw new PromoteError(`r2 rollback: archived manifest URLs do not match origin ${normalizedOrigin}`)
  await verifyR2Binary(config, dmgKey, targetManifest.size, targetManifest.sha256)
  await verifyR2Binary(config, zipKey, targetManifest.zip_size, targetManifest.zip_sha256)

  const previousLatest = await getR2Json(config, UPDATES_LATEST_JSON)
  const at = now()
  const eventKey = `updates/events/${eventTimestamp(at)}-rollback-${version}-b${buildNumber}-${eventSuffix()}.json`
  const eventRecord = {
    schemaVersion: 1, action: 'rollback', at,
    from: summarizePointer(previousLatest), to: summarizePointer(targetManifest),
    ...(reason ? { reason } : {}), ...(actor ? { actor } : {}),
  }

  const objects = [
    await putR2Object(config, UPDATES_STABLE_YML, archivedFeedText, YAML_TYPE),
    await putR2Object(config, UPDATES_LATEST_YML, archivedFeedText, YAML_TYPE),
    await putR2Object(config, UPDATES_LATEST_JSON, archivedManifestText, JSON_TYPE),
    await putR2Object(config, eventKey, `${JSON.stringify(eventRecord, null, 2)}\n`, JSON_TYPE, { createOnly: true, cacheControl: IMMUTABLE_CACHE }),
  ]

  const summary = { action: 'rollback', version, build: buildNumber, url: targetManifest.url, event_key: eventKey, objects }
  log(JSON.stringify(summary))
  return summary
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: {
        rollback: { type: 'boolean' }, receipt: { type: 'string' }, changelog: { type: 'string' },
        origin: { type: 'string' }, stage: { type: 'boolean' }, version: { type: 'string' },
        build: { type: 'string' }, reason: { type: 'string' }, 'run-id': { type: 'string' },
        'run-attempt': { type: 'string' }, 'run-url': { type: 'string' }, actor: { type: 'string' },
        'write-release-notes': { type: 'string' },
      },
    })
    if (values.rollback) {
      await rollbackRelease({ version: values.version, build: values.build, origin: values.origin, reason: values.reason, actor: values.actor })
    } else {
      if (!values.receipt || !values.changelog) {
        throw new PromoteError('usage: --receipt FILE --changelog FILE [--origin URL] [--stage] | --rollback --version V --build N')
      }
      await promoteRelease({
        receiptPath: values.receipt, changelogPath: values.changelog, origin: values.origin, stage: Boolean(values.stage),
        runId: values['run-id'], runAttempt: values['run-attempt'], runUrl: values['run-url'], actor: values.actor,
        writeReleaseNotesPath: values['write-release-notes'],
      })
    }
  } catch (error) {
    console.error(error instanceof PromoteError || error instanceof R2ClientError ? error.message : `r2 promote: ${error.code ?? error.name}`)
    process.exitCode = 1
  }
}
