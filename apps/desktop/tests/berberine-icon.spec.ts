import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { iconDifference, markProblems } from '../scripts/berberine-icon.mjs'

const resource = (name: string): string => fileURLToPath(new URL(`../resources/${name}`, import.meta.url))

describe('berberine app icon (rename.places.display)', () => {
  it.each(['icon', 'icon-macos', 'icon-windows'])('%s.svg shows the mark of the berberine site', async (name) => {
    expect(await markProblems(resource(`${name}.svg`))).toEqual([])
  })

  it.each(['icon', 'icon-macos', 'icon-windows'])('%s.png is the render of %s.svg', async (name) => {
    // electron-builder makes the .icns and the Windows .ico from these PNGs, so a stale PNG ships the old icon.
    expect(await iconDifference(resource(`${name}.png`), resource(`${name}.svg`))).toBeLessThan(2)
  })
})
