// The A/B metrics log of kit matching (spec `kit_matching`, S11): one JSONL line for each passing install and reload.
// The first guide starts the run. A later guide keeps that start. A switch change starts a new run.
// Run: corepack pnpm exec vitest run --root berberine/mcp tests/kit-metrics.test.ts
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { KitMetricsTracker } from '../src/kit-metrics.ts'

const VERSION_A = { askFirst: true, scanAtInstall: true }
const VERSION_B = { askFirst: false, scanAtInstall: true }
const AGENT = 'agent-1'
const SLUG = 'demo'

let folder: string
let logFile: string
let now: number

afterEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

/** A tracker whose clock is `now`, so a test can place each call. */
async function tracker(): Promise<KitMetricsTracker> {
  folder = await mkdtemp(join(tmpdir(), 'kit-metrics-'))
  logFile = join(folder, 'kit-matching-metrics.jsonl')
  now = 0
  return new KitMetricsTracker(logFile, () => now)
}

const pass = {
  agentId: AGENT,
  slug: SLUG,
  kitPartsImported: ['select.tsx'],
  rawControls: { count: 1, kinds: ['<select>'] },
}

async function lines(): Promise<Array<Record<string, unknown>>> {
  const text = await readFile(logFile, 'utf8')
  return text.trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>)
}

describe('kit matching metrics', () => {
  it('keeps the first guide time through a second guide, two refused installs, and a pass', async () => {
    const metrics = await tracker()
    metrics.noteGuide(AGENT, VERSION_A)
    now = 60_000
    metrics.noteGuide(AGENT, VERSION_A)
    metrics.noteRefusedInstall(AGENT, VERSION_A)
    metrics.noteRefusedInstall(AGENT, VERSION_A)
    now = 300_000
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A })
    const [line] = await lines()
    expect(line).toMatchObject({
      agentId: AGENT,
      slug: SLUG,
      action: 'install',
      switches: VERSION_A,
      elapsedMs: 300_000,
      attempts: 3,
      kitPartsImported: ['select.tsx'],
      rawControls: { count: 1, kinds: ['<select>'] },
    })
    expect(line?.ts).toBe(new Date(300_000).toISOString())
  })

  it('continues the same run for a refused reload and a passing reload', async () => {
    const metrics = await tracker()
    metrics.noteGuide(AGENT, VERSION_A)
    metrics.noteRefusedInstall(AGENT, VERSION_A)
    metrics.noteRefusedInstall(AGENT, VERSION_A)
    now = 300_000
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A })
    metrics.noteRefusedReload(AGENT, SLUG, VERSION_A)
    now = 420_000
    await metrics.recordPass({ ...pass, action: 'reload', switches: VERSION_A })
    const [, reload] = await lines()
    expect(reload).toMatchObject({ action: 'reload', elapsedMs: 420_000, attempts: 5, switches: VERSION_A })
  })

  it('starts a new run when the switches change, with no listener', async () => {
    const metrics = await tracker()
    metrics.noteGuide(AGENT, VERSION_A)
    metrics.noteRefusedInstall(AGENT, VERSION_A)
    metrics.noteRefusedInstall(AGENT, VERSION_A)
    now = 300_000
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A })
    now = 500_000
    metrics.noteGuide(AGENT, VERSION_B)
    now = 510_000
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_B })
    const written = await lines()
    expect(written).toHaveLength(2)
    expect(written[1]).toMatchObject({ action: 'install', elapsedMs: 10_000, attempts: 1, switches: VERSION_B })
  })

  it('starts a new clock on the first guide after a pass and keeps that clock', async () => {
    const metrics = await tracker()
    metrics.noteGuide(AGENT, VERSION_A)
    now = 300_000
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A })
    now = 400_000
    metrics.noteGuide(AGENT, VERSION_A)
    now = 410_000
    metrics.noteGuide(AGENT, VERSION_A)
    now = 450_000
    await metrics.recordPass({ ...pass, action: 'reload', switches: VERSION_A })
    const written = await lines()
    expect(written[0]).toMatchObject({ elapsedMs: 300_000, attempts: 1 })
    expect(written[1]).toMatchObject({ action: 'reload', elapsedMs: 50_000, attempts: 2, switches: VERSION_A })
  })

  it('rejects a pass when the log path is a directory', async () => {
    folder = await mkdtemp(join(tmpdir(), 'kit-metrics-'))
    await mkdir(join(folder, 'kit-matching-metrics.jsonl'))
    now = 0
    const metrics = new KitMetricsTracker(join(folder, 'kit-matching-metrics.jsonl'), () => now)
    metrics.noteGuide(AGENT, VERSION_A)
    await expect(metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A })).rejects.toThrow()
  })

  it('isolates late completions from an earlier switch epoch (late_result)', async () => {
    const metrics = await tracker()
    const runA = metrics.observe(VERSION_A)
    metrics.noteGuide(AGENT, VERSION_A, runA)
    now = 80
    const runB = metrics.observe(VERSION_B)
    metrics.noteGuide(AGENT, VERSION_B, runB)
    now = 90
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A }, runA)
    now = 150
    await metrics.recordPass({ ...pass, action: 'reload', switches: VERSION_B }, runB)
    const written = await lines()
    expect(written).toHaveLength(2)
    expect(written[0]).toMatchObject({ action: 'install', switches: VERSION_A, elapsedMs: 90, attempts: 1 })
    expect(written[1]).toMatchObject({ action: 'reload', switches: VERSION_B, elapsedMs: 70, attempts: 1 })
  })

  it('resets active runs when observe sees B or absent state before returning to A', async () => {
    const metrics = await tracker()
    const a1 = metrics.observe(VERSION_A)
    metrics.noteGuide(AGENT, VERSION_A, a1)
    now = 20
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A }, a1)

    now = 40
    metrics.observe(VERSION_B)
    now = 60
    const a2 = metrics.observe(VERSION_A)
    metrics.noteGuide(AGENT, VERSION_A, a2)
    now = 90
    await metrics.recordPass({ ...pass, action: 'reload', switches: VERSION_A }, a2)

    now = 110
    metrics.observe(undefined)
    now = 130
    const a3 = metrics.observe(VERSION_A)
    metrics.noteGuide(AGENT, VERSION_A, a3)
    now = 155
    await metrics.recordPass({ ...pass, action: 'reload', switches: VERSION_A }, a3)

    const written = await lines()
    expect(written).toHaveLength(3)
    expect(written[1]).toMatchObject({ action: 'reload', elapsedMs: 30, attempts: 1, switches: VERSION_A })
    expect(written[2]).toMatchObject({ action: 'reload', elapsedMs: 25, attempts: 1, switches: VERSION_A })
  })

  it('retains only current run state across 1,000 alternating guides while in-flight refs still log cleanly', async () => {
    const metrics = await tracker()
    const inFlightA = metrics.observe(VERSION_A)
    metrics.noteGuide(AGENT, VERSION_A, inFlightA)

    for (let i = 0; i < 1000; i += 1) {
      now = i + 1
      metrics.noteGuide(AGENT, i % 2 === 0 ? VERSION_B : VERSION_A)
    }

    for (const value of Object.values(metrics)) {
      if (value instanceof Map || value instanceof Set || Array.isArray(value)) {
        const count = Array.isArray(value) ? value.length : value.size
        expect(count).toBeLessThanOrEqual(1)
      }
    }

    now = 1500
    await metrics.recordPass({ ...pass, action: 'install', switches: VERSION_A }, inFlightA)
    now = 1600
    await metrics.recordPass({ ...pass, action: 'reload', switches: VERSION_A })
    const written = await lines()
    expect(written[0]).toMatchObject({ action: 'install', switches: VERSION_A, elapsedMs: 1500, attempts: 1 })
    expect(written[1]).toMatchObject({ action: 'reload', switches: VERSION_A, elapsedMs: 600, attempts: 1 })
  })
})
