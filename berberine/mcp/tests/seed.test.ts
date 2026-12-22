import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEED_RECORD, seedWidgets, type SeedDeps } from '../src/seed.ts'

let work: string
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'seed-'))
  mkdirSync(join(work, 'seed', 'canvas'), { recursive: true })
})
afterEach(() => { rmSync(work, { recursive: true, force: true }) })

/** One host start. `source` is the source folder of the installed canvas, or undefined when the operator removed it. */
function start(state: { source: string | undefined, stale?: boolean, returns: boolean, fail?: boolean }) {
  writeFileSync(join(work, SEED_RECORD), JSON.stringify({ seeded: ['canvas'] }))
  const install = vi.fn<SeedDeps['install']>(() => {
    if (state.fail === true) return Promise.reject(new Error('the install failed'))
    state.returns = true
    return Promise.resolve({ slug: 'canvas', replaced: true, application: 'applied', programUpdated: false, gates: [], warnings: [] })
  })
  const warn = vi.fn()
  const run = () => seedWidgets({
    install, source: () => Promise.resolve(state.source), stale: () => Promise.resolve(state.stale ?? false), hasReturns: () => Promise.resolve(state.returns),
    profileDir: work, seedRoot: join(work, 'seed'), logger: { info: () => {}, warn },
  })
  return { install, run, warn }
}
const SEED_SOURCE = '/Applications/old.app/widget/seed/canvas'

describe('contract.existing: a seed widget from before the contract', () => {
  it('installs again from the seed folder one time', async () => {
    const { install, run } = start({ source: SEED_SOURCE, returns: false })
    expect((await run()).rebuilt).toEqual(['canvas'])
    expect(install).toHaveBeenCalledWith(join(work, 'seed', 'canvas'))
    expect((await run()).rebuilt).toEqual([])
    expect(install).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the operator removed', { source: undefined, returns: false }],
    ['an agent installed from another folder', { source: '/Users/me/widgets/canvas', returns: false }],
    ['is up to date', { source: SEED_SOURCE, returns: true }],
  ])('stays as it is when %s', async (_case, state) => {
    const { install, run } = start(state)
    expect(await run()).toMatchObject({ installed: [], recorded: ['canvas'], rebuilt: [], failed: [] })
    expect(install).not.toHaveBeenCalled()
  })

  it('tries one time at each start after a failure, and keeps the record', async () => {
    const { install, run, warn } = start({ source: SEED_SOURCE, stale: true, returns: false, fail: true })
    expect((await run()).failed).toEqual(['canvas'])
    expect(install).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(JSON.parse(readFileSync(join(work, SEED_RECORD), 'utf8'))).toEqual({ seeded: ['canvas'] })
  })
})
