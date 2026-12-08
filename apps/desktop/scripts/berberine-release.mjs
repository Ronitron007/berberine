/** Product identity for fork-owned desktop builds. The DSH package manifests version the runtime. */
import { readFileSync } from 'node:fs'
import { valid } from 'semver'

/** Validate the version and native build recorded in the fork release file. */
export function parseBerberineRelease(text, source) {
  const release = JSON.parse(text)
  if (typeof release?.version !== 'string' || !/^\d+\.\d+\.\d+$/u.test(release.version) || valid(release.version) !== release.version) {
    throw new Error(`${source}: version must be a canonical major.minor.patch`)
  }
  if (!Number.isSafeInteger(release.build) || release.build < 1) {
    throw new Error(`${source}: build must be a positive safe integer`)
  }
  return { version: release.version, build: release.build }
}

/** Read the release at packaging time, before any build artifacts are written. */
export function readBerberineRelease() {
  const source = new URL('../../../berberine/release.json', import.meta.url)
  const text = readFileSync(source, 'utf8')
  try {
    return parseBerberineRelease(text, source.pathname)
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`${source.pathname}: invalid JSON`, { cause: error })
    throw error
  }
}
