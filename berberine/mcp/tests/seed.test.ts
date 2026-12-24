import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEED_RECORD, seedWidgets, type SeedDeps } from '../src/seed.ts'
import { chatReader } from '../widget/seed/handoff/src/chats.ts'

let work: string
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'seed-'))
  mkdirSync(join(work, 'seed', 'canvas'), { recursive: true })
})
afterEach(() => { rmSync(work, { recursive: true, force: true }) })

function start(state: { source: string | undefined, stale?: boolean, returns: boolean, fail?: boolean }) {
  writeFileSync(join(work, SEED_RECORD), JSON.stringify({ seeded: ['canvas'] }))
  const install = vi.fn<SeedDeps['install']>(() => {
    if (state.fail === true) return Promise.reject(new Error('the install failed'))
    state.returns = true
    return Promise.resolve({ slug: 'canvas', replaced: true, application: 'applied', programUpdated: false, gates: [], warnings: [] })
  })
  const warn = vi.fn()
  const run = () => seedWidgets({
    install, source: () => Promise.resolve(state.source), stale: () => Promise.resolve(state.stale ?? false), hasReturns: () => Promise.resolve(state.returns), startMinimised: () => Promise.resolve(),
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

describe('setup_flow.default_widgets: the first start with a seed widget', () => {
  function firstStart(sources: Record<string, string>, fails = false) {
    mkdirSync(join(work, 'seed', 'morning'))
    const calls: string[] = []
    const run = () => seedWidgets({
      install: (dir) => {
        const slug = dir.split('/').at(-1) ?? ''
        calls.push(`install ${slug}`)
        if (fails) return Promise.reject(new Error('the install failed'))
        return Promise.resolve({ slug, replaced: false, application: 'applied', programUpdated: false, gates: [], warnings: [] })
      },
      startMinimised: (slug) => { calls.push(`minimise ${slug}`); return Promise.resolve() },
      source: (slug) => Promise.resolve(sources[slug]), stale: () => Promise.resolve(false), hasReturns: () => Promise.resolve(true),
      profileDir: work, seedRoot: join(work, 'seed'), logger: { info: () => {}, warn: () => {} },
    })
    return { calls, run }
  }

  it('puts a new slug in the dock before its install, and shows only the canvas', async () => {
    const { calls, run } = firstStart({})
    expect((await run()).installed).toEqual(['canvas', 'morning'])
    expect(calls).toEqual(['install canvas', 'minimise morning', 'install morning'])
    expect((await run()).recorded).toEqual(['canvas', 'morning'])
    expect(calls).toHaveLength(3)
  })

  it('only records a slug that has a source, and leaves its window alone', async () => {
    const { calls, run } = firstStart({ canvas: '/Users/me/widgets/canvas', morning: '/Users/me/widgets/morning' })
    expect(await run()).toMatchObject({ installed: [], failed: [] })
    expect(calls).toEqual([])
    expect(JSON.parse(readFileSync(join(work, SEED_RECORD), 'utf8'))).toEqual({ seeded: ['canvas', 'morning'] })
  })

  it('tries again at the next start after a failed install', async () => {
    const { calls, run } = firstStart({}, true)
    expect((await run()).failed).toEqual(['canvas', 'morning'])
    expect((await run()).failed).toEqual(['canvas', 'morning'])
    expect(calls.filter((call) => call === 'install morning')).toHaveLength(2)
  })
})

const SEED_ROOT = fileURLToPath(new URL('../widget/seed/', import.meta.url))

describe('the seed widgets that ship', () => {
  it('are the four default widgets', () => {
    expect(readdirSync(SEED_ROOT).filter((name) => !name.startsWith('.')).sort()).toEqual(['canvas', 'handoff', 'morning', 'scene-slot'])
  })

  it('hold no word of the operator outside bundled code', () => {
    const words = /rohan|malik|\/Users\/|get a job|gre-vocab|council|review-lens/i
    const files = readdirSync(SEED_ROOT, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((path) => !path.includes('/vendor/'))
    expect(files.length).toBeGreaterThan(40)
    expect(files.filter((path) => words.test(path.slice(SEED_ROOT.length)) || words.test(readFileSync(path, 'utf8')))).toEqual([])
  })

  it('Sync gives an empty list on a Mac with no Claude app', async () => {
    const missing = join(work, 'no-such-folder')
    expect(await chatReader(missing, missing)(Date.now())).toEqual([])
  })

  it('Sync reads a chat and the question at its end', async () => {
    const [records, transcripts] = [join(work, 'records', 'a', 'b'), join(work, 'transcripts', '-tmp-shop')]
    for (const dir of [records, transcripts]) mkdirSync(dir, { recursive: true })
    const now = Date.now()
    const record = { sessionId: 'local_1', cliSessionId: 'one', cwd: '/tmp/shop', title: 'Paper', lastActivityAt: now, lastTurnEdgeAt: now }
    writeFileSync(join(records, 'local_1.json'), JSON.stringify(record))
    writeFileSync(join(records, 'local_2.json'), '{ not json')
    const said = { type: 'assistant', message: { id: 'm1', content: [{ type: 'text', text: 'Both are ready.\nMatt or gloss?' }] } }
    writeFileSync(join(transcripts, 'one.jsonl'), `${JSON.stringify({ type: 'user', message: { content: 'go' } })}\n${JSON.stringify(said)}\n`)
    const read = chatReader(join(work, 'records'), join(work, 'transcripts'))
    expect(await read(now)).toEqual([{ chatId: 'local_1', title: 'Paper', place: 'shop', summary: '', next: 'Matt or gloss?', waiting: true, finished: false, updatedAt: now }])
  })
})
