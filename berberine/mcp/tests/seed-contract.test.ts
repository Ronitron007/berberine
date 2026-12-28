import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { contractGaps, createSlot, loadCatalog, slotCatalogFile } from '@berberine/widgets/composable'
import { expect, it, vi } from 'vitest'

type Definition = Parameters<typeof contractGaps>[0] & { slug: string }
interface Seed { apply(ctx: object): void }

const SEED_ROOT = fileURLToPath(new URL('../widget/seed/', import.meta.url))
const seeds = readdirSync(SEED_ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
const slot = createSlot({ catalog: loadCatalog(slotCatalogFile), running: () => undefined })

it.each(seeds)('the seed widget %s has no contract gap, so widget_install takes it', async (seed) => {
  const { apply } = await import(`${SEED_ROOT}${seed}/src/index.ts`) as Seed
  const register = vi.fn<(def: Definition) => void>()
  const ignore = () => undefined
  apply({ slot, widgets: { register, update: () => Promise.resolve(), slot }, effect: ignore, interval: ignore, timeout: ignore, logger: { warn: ignore } })
  expect(register.mock.calls.map(([def]) => [def.slug, contractGaps(def)])).toEqual([[seed, []]])
})
