/** Desktop build facts shared by the native About panel and early crash recovery. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface DesktopBuildIdentity {
  readonly version: string
  readonly build?: number
  readonly commit?: string
  readonly dirty?: boolean
  readonly runtimeVersion?: string
  readonly development: boolean
}

function isManifest(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function metadata(path: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return isManifest(value) ? value : {}
  } catch (error) {
    // Fatal recovery can run with damaged or missing metadata.
    if (error instanceof SyntaxError || (error instanceof Error && 'code' in error)) return {}
    throw error
  }
}

/** Read the installed manifest even when startup failed before the widget host was ready. */
export function readDesktopBuildIdentity(root: string, packaged: boolean, fallbackVersion: string): DesktopBuildIdentity {
  const manifest = metadata(join(root, 'package.json'))
  const release = packaged ? manifest : metadata(join(root, '../../deepwidgets/release.json'))
  const build = packaged ? manifest.deepwidgetsBuild : release.build
  const commit = packaged ? manifest.dshBuildCommit : process.env.DSH_DESKTOP_BUILD_COMMIT
  const dirty = packaged ? manifest.dshBuildDirty : process.env.DSH_DESKTOP_BUILD_DIRTY === '1'
  const runtime = packaged ? manifest.deepwidgetsRuntimeVersion : manifest.version
  return {
    version: typeof release.version === 'string' ? release.version : fallbackVersion,
    development: !packaged,
    ...(typeof build === 'number' && Number.isSafeInteger(build) && build > 0 && { build }),
    ...(typeof commit === 'string' && /^[a-f0-9]{40}$/u.test(commit) && { commit }),
    ...(typeof dirty === 'boolean' && typeof commit === 'string' && { dirty }),
    ...(typeof runtime === 'string' && { runtimeVersion: runtime }),
  }
}
