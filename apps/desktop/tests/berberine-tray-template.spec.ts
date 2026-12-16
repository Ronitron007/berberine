import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { renderTrayTemplate, TRAY_TEMPLATE_OUTPUTS, TRAY_TEMPLATE_SOURCE } from '../scripts/render-tray-icon.ts'

async function bitmap(png: string | Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, alpha: (x: number, y: number) => data[(y * info.width + x) * 4 + 3] }
}

describe('macOS menu bar icon (main_widget.menu_bar)', () => {
  it.each(TRAY_TEMPLATE_OUTPUTS)('the PNG of scale $scale is the render of trayTemplate.svg', async ({ scale, output }) => {
    const committed = await bitmap(output)
    const rendered = await bitmap(await renderTrayTemplate(readFileSync(TRAY_TEMPLATE_SOURCE), scale))
    expect([committed.width, committed.height]).toEqual([21 * scale, 16 * scale])
    expect(committed.data.equals(rendered.data)).toBe(true)
  })

  it.each(TRAY_TEMPLATE_OUTPUTS)('the PNG of scale $scale is black, and only its alpha has the shape', async ({ output }) => {
    const { data } = await bitmap(output)
    expect(data.every((value, index) => index % 4 === 3 || value === 0)).toBe(true)
  })

  it.each(TRAY_TEMPLATE_OUTPUTS)('the PNG of scale $scale is one solid pill with a transparent score in its middle', async ({ scale, output }) => {
    const { width, alpha } = await bitmap(output)
    const columns = Array.from({ length: width }, (_, x) => x)
    const score = columns.filter(x => x >= 10 * scale && x < 11 * scale)
    // From the top edge to the bottom edge of the pill: the score is empty, and the columns next to it are full.
    for (let y = 4 * scale; y < 12 * scale; y++) {
      expect(score.map(x => alpha(x, y))).toEqual(score.map(() => 0))
      expect([alpha(10 * scale - 1, y), alpha(11 * scale, y)]).toEqual([255, 255])
    }
    // The middle row has no other gap. The round ends leave the corners of the pill empty.
    expect(columns.filter(x => (alpha(x, 8 * scale) ?? 0) < 128)).toEqual(score)
    expect(alpha(0, 4 * scale)).toBeLessThan(64)
    expect(alpha(width - 1, 12 * scale - 1)).toBeLessThan(64)
    // Nothing is above or below the pill.
    expect(columns.some(x => alpha(x, 4 * scale - 1) !== 0 || alpha(x, 12 * scale) !== 0)).toBe(false)
  })
})
