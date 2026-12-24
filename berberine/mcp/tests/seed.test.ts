import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SEED_RECORD, seedWidgets, type SeedDeps } from '../src/seed.ts'
import { sourceHash } from '../src/shell-hash.ts'
import { chatReader } from '../widget/seed/handoff/src/chats.ts'

let work: string
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'seed-'))
  mkdirSync(join(work, 'seed', 'canvas'), { recursive: true })
})
afterEach(() => { rmSync(work, { recursive: true, force: true }) })

const SEED_SOURCE = '/Applications/old.app/widget/seed/canvas'

function write(path: string, text: string): void {
  const file = join(work, 'seed', 'canvas', path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, text)
}

async function installedCanvas(state: { source?: string | undefined, stale?: boolean, noHash?: boolean, fail?: boolean } = {}) {
  write('src/index.ts', 'one')
  write('page/child.tsx', 'one')
  const dir = join(work, 'seed', 'canvas')
  writeFileSync(join(work, SEED_RECORD), JSON.stringify({ seeded: ['canvas'] }))
  let hash = state.noHash === true ? undefined : await sourceHash(dir)
  const install = vi.fn<SeedDeps['install']>(async () => {
    if (state.fail === true) throw new Error('the install failed')
    hash = await sourceHash(dir)
    return { slug: 'canvas', replaced: true, application: 'applied', programUpdated: false, gates: [], warnings: [] }
  })
  const warn = vi.fn()
  const run = () => seedWidgets({
    install, source: () => Promise.resolve('source' in state ? state.source : SEED_SOURCE), stale: () => Promise.resolve(state.stale ?? false), installedHash: () => Promise.resolve(hash), startMinimised: () => Promise.resolve(),
    profileDir: work, seedRoot: join(work, 'seed'), logger: { info: () => {}, warn },
  })
  return { install, run, warn, dir }
}

describe('canvas.ship.update: an app with a new version of a seed widget', () => {
  it.each([
    ['a changed file of the host half', () => { write('src/index.ts', 'two') }],
    ['a changed file of the page', () => { write('page/child.tsx', 'two') }],
    ['a new file', () => { write('src/more/extra.ts', 'one') }],
    ['a removed file', () => { rmSync(join(work, 'seed', 'canvas', 'page', 'child.tsx')) }],
    ['a renamed file', () => { rmSync(join(work, 'seed', 'canvas', 'page', 'child.tsx')); write('page/other.tsx', 'one') }],
  ])('installs it again one time after %s', async (_case, change) => {
    const { install, run, dir } = await installedCanvas()
    expect((await run()).rebuilt).toEqual([])
    change()
    expect((await run()).rebuilt).toEqual(['canvas'])
    expect(install).toHaveBeenCalledWith(dir)
    expect((await run()).rebuilt).toEqual([])
    expect(install).toHaveBeenCalledTimes(1)
  })

  it('installs a widget of an older app, with no hash in its record, one time', async () => {
    const { install, run } = await installedCanvas({ noHash: true })
    expect((await run()).rebuilt).toEqual(['canvas'])
    expect((await run()).rebuilt).toEqual([])
    expect(install).toHaveBeenCalledTimes(1)
  })

  it('does not count a hidden file or node_modules as a change', async () => {
    const { install, run } = await installedCanvas()
    write('src/.DS_Store', 'x')
    write('page/node_modules/a/index.js', 'x')
    expect((await run()).rebuilt).toEqual([])
    expect(install).not.toHaveBeenCalled()
  })

  it.each([
    ['the operator removed', undefined],
    ['an agent installed from another folder', '/Users/me/widgets/canvas'],
  ])('leaves a widget that %s', async (_case, source) => {
    const { install, run } = await installedCanvas({ source, noHash: true, stale: true })
    expect(await run()).toMatchObject({ installed: [], recorded: ['canvas'], rebuilt: [], failed: [] })
    expect(install).not.toHaveBeenCalled()
  })

  it('tries one time at each start after a failure, and keeps the record', async () => {
    const { install, run, warn } = await installedCanvas({ noHash: true, fail: true })
    expect((await run()).failed).toEqual(['canvas'])
    expect((await run()).failed).toEqual(['canvas'])
    expect(install).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledTimes(2)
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
      source: (slug) => Promise.resolve(sources[slug]), stale: () => Promise.resolve(false), installedHash: () => Promise.resolve(undefined),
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
