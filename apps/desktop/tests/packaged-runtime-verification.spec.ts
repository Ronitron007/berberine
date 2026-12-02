import { parseDeepwidgetsRelease, readDeepwidgetsRelease } from '../scripts/deepwidgets-release.mjs'
import { describe, expect, it, vi } from 'vitest'

const { verifyDesktopRuntime } = vi.hoisted(() => ({
  verifyDesktopRuntime: vi.fn<(root: string, expected: string) => Promise<void>>(async () => undefined),
}))
// The hook imports the built tree, which a clean checkout has not produced; this is the path it resolves.
vi.mock('/apps/desktop/lib/types/runtime-tree.js', () => ({ verifyDesktopRuntime }))
vi.mock('../scripts/windows-asar-unpack.mjs', async importOriginal => ({
  ...await importOriginal<typeof import('../scripts/windows-asar-unpack.mjs')>(),
  verifyWindowsAsarUnpack: async () => undefined,
}))

const ENVIRONMENT = {
  DSH_DESKTOP_APP_ID: 'com.example.installer',
  DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://policy.example.com',
  DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://login.example.com'] }),
  DSH_DESKTOP_TARGET_PLATFORM: 'win32',
  DSH_DESKTOP_TARGET_ARCH: 'x64',
  DSH_DESKTOP_UNSIGNED: '1',
  DOWNLOAD_TEST_ORIGIN: 'https://desktop-updates.example.com',
  DOWNLOAD_TEST_RELEASE_ID: '0123456789abcdef0123456789abcdef',
}

const CONTEXT = { appOutDir: 'out', packager: { getResourcesDir: () => 'out/resources' } }

/**
 * Run the packaging hook that verifies the bundled runtime.
 * @returns The version that hook required the runtime to declare.
 */
async function requiredRuntimeVersion(preparedRuntime?: string, preparedRuntimeVersion?: string): Promise<unknown> {
  verifyDesktopRuntime.mockClear()
  const { createElectronBuilderConfig } = await import('../scripts/electron-builder-config.mjs')
  const config = createElectronBuilderConfig(ENVIRONMENT, 'win32', 'x64', preparedRuntime, preparedRuntimeVersion)
  await config.afterPack(CONTEXT as never)
  return verifyDesktopRuntime.mock.calls[0]?.[1]
}

describe('packaged runtime verification', () => {
  it.each([{ version: '01.3.0', build: 1 }, { version: '0.3.0-beta.1', build: 1 },
    { version: '0.3.0', build: 1.5 }, { version: '0.3.0', build: 0 }])('rejects invalid release metadata %j', value => {
    expect(() => parseDeepwidgetsRelease(JSON.stringify(value), 'release.json')).toThrow(/release.json/u)
  })

  it('stamps the fork version and numeric native build on a standalone signed Mac', async () => {
    const { createElectronBuilderConfig } = await import('../scripts/electron-builder-config.mjs')
    const release = readDeepwidgetsRelease()
    const config = createElectronBuilderConfig({ DSH_DESKTOP_AUTO_UPDATE_ENV: 'none', DSH_DESKTOP_APP_ID: 'com.rohanmalik.deepwidgets',
      DSH_DESKTOP_MACOS_SIGNING_IDENTITY: 'Fixture', DSH_DESKTOP_MACOS_TEAM_ID: 'A123456789',
      APPLE_KEYCHAIN_PROFILE: 'fixture', DSH_DESKTOP_TARGET_PLATFORM: 'darwin', DSH_DESKTOP_TARGET_ARCH: 'arm64' }, 'darwin', 'arm64')
    expect(config.extraMetadata).toMatchObject({ version: release.version, deepwidgetsBuild: release.build })
    expect(config.mac).toMatchObject({ bundleShortVersion: release.version, bundleVersion: String(release.build) })
    expect(config.publish).toBeNull()
  })

  it('requires the DSH version when the target tree supplies the runtime', async () => {
    const productVersion = (JSON.parse(
      await import('node:fs/promises').then(async fs => fs.readFile(new URL('../package.json', import.meta.url), 'utf8')),
    ) as { version: string }).version
    expect(await requiredRuntimeVersion()).toBe(productVersion)
  })

  it('requires the version installed-update qualification wrote into its private runtime', async () => {
    // Qualification rewrites the runtime's own version, so comparing against the product version would always fail.
    expect(await requiredRuntimeVersion('/qualification/dsh', '0.1.6-alpha.2.20260921.1')).toBe('0.1.6-alpha.2.20260921.1')
  })

  it('does not let a build version change what the bundled runtime must declare', async () => {
    const productVersion = (JSON.parse(
      await import('node:fs/promises').then(async fs => fs.readFile(new URL('../package.json', import.meta.url), 'utf8')),
    ) as { version: string }).version
    const { createElectronBuilderConfig } = await import('../scripts/electron-builder-config.mjs')
    verifyDesktopRuntime.mockClear()
    const release = readDeepwidgetsRelease()
    const effective = `${release.version}-test.20260921.1`
    const config = createElectronBuilderConfig(
      { ...ENVIRONMENT, DSH_DESKTOP_BUILD_VERSION: effective }, 'win32', 'x64')
    expect(config.extraMetadata).toMatchObject({ version: effective, deepwidgetsBuild: release.build, deepwidgetsRuntimeVersion: productVersion })
    await config.afterPack(CONTEXT as never)
    expect(verifyDesktopRuntime.mock.calls[0]?.[1]).toBe(productVersion)
  })
})
