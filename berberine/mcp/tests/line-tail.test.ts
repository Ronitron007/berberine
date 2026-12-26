import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { CALL_FILES_LIMITS, CallFiles } from '../src/call-files.ts'
import { readTail, type TailPlace } from '../src/line-tail.ts'

const FIRST = '2026-12-25.0001.jsonl'
const SECOND = '2026-12-26.0001.jsonl'

let folder: string
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'line-tail-')) })
afterEach(() => { rmSync(folder, { recursive: true, force: true }) })

const write = (part: string, text: string): void => { appendFileSync(join(folder, part), text) }

async function read(from?: TailPlace, limit = Infinity): Promise<{ lines: string[], place: TailPlace | undefined, isAtEnd: boolean }> {
  const lines: string[] = []
  const tail = await readTail(new CallFiles(folder, CALL_FILES_LIMITS, Date.now), from, (line) => lines.push(line.toString()) < limit ? 'next' : 'stop')
  return { lines, ...tail }
}

it('gives each line of each part one time, in order', async () => {
  write(FIRST, 'a\nb\n')
  write(SECOND, 'c\n')
  const first = await read()
  expect(first).toMatchObject({ lines: ['a', 'b', 'c'], isAtEnd: true })
  write(SECOND, 'd\n')
  expect((await read(first.place)).lines).toEqual(['d'])
})

it('goes on after the line where it stopped', async () => {
  write(FIRST, 'a\nb\n')
  write(SECOND, 'c\n')
  const first = await read(undefined, 1)
  expect(first).toMatchObject({ lines: ['a'], isAtEnd: false })
  expect((await read(first.place)).lines).toEqual(['b', 'c'])
})

it('waits for the end of a line that is half written', async () => {
  write(FIRST, 'a\nhal')
  const first = await read()
  expect(first.lines).toEqual(['a'])
  write(FIRST, 'f\n')
  expect((await read(first.place)).lines).toEqual(['half'])
})

it('reads a new file with the old name from its start', async () => {
  write(FIRST, 'old\n')
  const { place } = await read()
  writeFileSync(join(folder, 'new'), 'new\n')
  renameSync(join(folder, 'new'), join(folder, FIRST))
  expect((await read(place)).lines).toEqual(['new'])
})

it('goes on with the next part when the old one is deleted', async () => {
  write(FIRST, 'a\n')
  const { place } = await read()
  rmSync(join(folder, FIRST))
  write(SECOND, 'b\n')
  expect((await read(place)).lines).toEqual(['b'])
})

it('reads a line that is longer than one chunk', async () => {
  const long = 'x'.repeat(5 * 1024 * 1024)
  write(FIRST, `${long}\nb\n`)
  expect((await read()).lines.map((line) => line.length)).toEqual([long.length, 1])
})

it('gives nothing for a folder that does not exist', async () => {
  rmSync(folder, { recursive: true })
  expect(await read()).toEqual({ lines: [], place: undefined, isAtEnd: true })
})
