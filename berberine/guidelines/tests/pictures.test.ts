import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openPictures } from '../src/pictures.ts'

let folder = ''
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'guidelines-'))
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(folder, { recursive: true, force: true })
})

it.each(['https://example.com/a.png', 'http://developer.apple.com/a.png', 'file:///etc/passwd'])('never loads %s', async (url) => {
  const fetching = vi.fn()
  vi.stubGlobal('fetch', fetching)
  await expect(openPictures(folder).file({ url, type: 'image' }, 'small')).rejects.toThrow('not a host of the two guides')
  expect(fetching).not.toHaveBeenCalled()
})

it('tells the answer of the guide and leaves no half file', async () => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
  await expect(openPictures(folder).file({ url: 'https://developer.apple.com/a.png', type: 'image' }, 'small')).rejects.toThrow('404')
  expect(await readdir(folder)).toEqual([])
})

it('stops a picture that is too large before the end, and follows no redirect', async () => {
  const asked: RequestInit[] = []
  let sent = 0
  const endless = new ReadableStream<Uint8Array>({ pull: (stream) => { sent += 1; stream.enqueue(new Uint8Array(5_000_000)) } })
  vi.stubGlobal('fetch', async (_url: URL, options: RequestInit) => { asked.push(options); return new Response(endless) })
  await expect(openPictures(folder).file({ url: 'https://developer.apple.com/a.png', type: 'image' }, 'small')).rejects.toThrow('too large')
  expect(sent).toBeLessThan(12)
  expect(asked[0]?.redirect).toBe('error')
  expect(await readdir(folder)).toEqual([])
})

it('asks one more time when the connection drops', async () => {
  const fetching = vi.fn().mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValue(new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetching)
  await expect(openPictures(folder).file({ url: 'https://developer.apple.com/a.png', type: 'image' }, 'small')).rejects.toThrow('404')
  expect(fetching).toHaveBeenCalledTimes(2)
})
