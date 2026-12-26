/** The packaged payload outside the application archive has pnpm and nothing else. */

import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ root: '' }))
vi.mock('../scripts/desktop-build-paths.mjs', async importOriginal => ({
  ...await importOriginal<typeof import('../scripts/desktop-build-paths.mjs')>(),
  resolveDesktopBuildTarget: () => 'mac-arm64',
  resolveDesktopTargetBuildPaths: () => ({ runtime: state.root }),
}))
const { preparePrimaryRuntime, smokePrimaryRuntime } = await import('../scripts/prepare-primary-runtime.ts')

beforeAll(async () => {
  state.root = await mkdtemp(join(tmpdir(), 'desktop-primary-runtime-'))
  await preparePrimaryRuntime()
})
afterAll(() => rm(state.root, { recursive: true, force: true }))

it('prepares pnpm with no Python and no second Node', () => {
  const root = join(state.root, 'primary-runtime')
  expect(readdirSync(root)).toEqual(['dependencies'])
  expect(readdirSync(join(root, 'dependencies'))).toEqual(['pnpm'])
  expect(existsSync(join(root, 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'))).toBe(true)
  expect(readdirSync(join(root, 'dependencies', 'pnpm', 'dist', 'node_modules', '@reflink')).sort()).toEqual(['reflink', 'reflink-darwin-arm64'])
})

it('refuses a pnpm that reports another version than its package', () => {
  const root = join(state.root, 'primary-runtime')
  writeFileSync(join(root, 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'), "console.log('0.0.0')\n")
  expect(() => { smokePrimaryRuntime(root) }).toThrow('pnpm reports 0.0.0')
})
