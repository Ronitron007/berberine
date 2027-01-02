import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { runGates } from '../src/creation.ts'

let root: string

const openBuildTools = (): string[] => execFileSync('/bin/ps', ['-axo', 'ppid=,command='], { encoding: 'utf8' })
  .split('\n').map((line) => line.trim()).filter((line) => line.startsWith(`${String(process.pid)} `) && line.includes('--service='))

async function brokenWidget(name: string, lines: number): Promise<string> {
  const dir = join(root, name)
  await mkdir(join(dir, 'src'), { recursive: true })
  await writeFile(join(dir, 'src', 'index.ts'), `${'void 0\n'.repeat(lines)}import './missing-${name}.ts'\n`)
  return dir
}

beforeAll(async () => { root = await mkdtemp(join(tmpdir(), 'berberine-build-tool-')) })
afterAll(async () => { await rm(root, { recursive: true, force: true }) })

it('memory_use.build_tool: parallel builds each give their own answer, and no build tool stays after the last one', async () => {
  const names = ['one', 'two', 'three']
  const dirs = await Promise.all(names.map((name, index) => brokenWidget(name, index * 400)))
  const roots = { slugDir: () => root, stagingRoot: root }
  const outcomes = await Promise.all(dirs.map((dir) => runGates(dir, roots)))
  outcomes.forEach(({ gates }, index) => {
    expect(gates.map(({ gate, ok }) => [gate, ok])).toEqual([['compile', false]])
    expect(gates[0]?.diagnostics.join('\n')).toContain(`missing-${names[index]}.ts`)
  })
  await vi.waitFor(() => { expect(openBuildTools()).toEqual([]) })
})

it('memory_use.build_tool: a build after the stop works', async () => {
  const { gates } = await runGates(await brokenWidget('later', 0), { slugDir: () => root, stagingRoot: root })
  expect(gates[0]?.diagnostics.join('\n')).toContain('missing-later.ts')
})
