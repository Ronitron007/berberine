import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it, vi } from 'vitest'

vi.mock('electron', () => { throw new Error('a berberine-*-protocol.ts file loaded electron') })

const source = new URL('../src/', import.meta.url)
const protocolFiles = readdirSync(fileURLToPath(source)).filter((name) => /^berberine-.*-protocol\.ts$/u.test(name))

it('finds the protocol files', () => {
  expect(protocolFiles).toContain('berberine-window-front-protocol.ts')
})

it.each(protocolFiles)('%s loads no electron, because the Host and the package scripts load it under plain Node', async (name) => {
  await expect(import(new URL(name, source).href)).resolves.toBeDefined()
})
