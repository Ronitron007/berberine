import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { acquireWidgetsWriter } from '../src/storage-writer.ts'

const opened = vi.hoisted((): string[] => [])
vi.mock('node:sqlite', async (original) => {
  const sqlite = await original<typeof import('node:sqlite')>()
  return {
    ...sqlite,
    DatabaseSync: class extends sqlite.DatabaseSync {
      constructor(path: string) {
        super(path)
        opened.push(path)
      }
    },
  }
})
vi.mock('node:fs/promises', async (original) => {
  const files = await original<typeof import('node:fs/promises')>()
  const open: typeof files.open = async (path, ...rest) => {
    opened.push(String(path))
    return files.open(path, ...rest)
  }
  return { ...files, open }
})

const homes: string[] = []
afterEach(async () => {
  opened.length = 0
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })))
})

it('opens the lock file for one of two overlapping acquires only, because a close in this process drops its fcntl locks', async () => {
  const home = await mkdtemp(join(tmpdir(), 'berberine-writer-'))
  homes.push(home)
  const results = await Promise.allSettled([acquireWidgetsWriter(home), acquireWidgetsWriter(home)])
  const lockFile = join(home, 'storages', 'widgets.writer')
  expect(opened).toEqual([lockFile, lockFile])
  const held = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  expect(held).toHaveLength(1)
  expect(results.find((result) => result.status === 'rejected')?.reason).toMatchObject({ code: 'writer-held' })

  await expect(acquireWidgetsWriter(home)).rejects.toMatchObject({ code: 'writer-held' })
  expect(opened).toHaveLength(2)
  await held[0]?.release()
  const next = await acquireWidgetsWriter(home)
  await next.release()
})
