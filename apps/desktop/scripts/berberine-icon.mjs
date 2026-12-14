/**
 * Pixel checks of the berberine app icon (spec `rename.places.display`). The mark comes from
 * `Ronitron007/berberine-site` `public/favicon.svg`: a dark tile with a yellow capsule and a thin dark divider.
 * The unit test `tests/berberine-icon.spec.ts` checks the committed sources, and `tools/smoke-packaged-app.mjs`
 * checks the `.icns` of a built app with the same functions.
 */

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

/** Colours of the site mark. */
export const BERBERINE_MARK = Object.freeze({ tile: '#1A1A1D', capsule: '#FFC41F', divider: '#0A0A0B' })

/** Edge of the bitmaps that the checks compare. */
const SAMPLE_EDGE = 64

/**
 * Decode an image (PNG, or an SVG at 72 dpi) to a square RGBA bitmap of the sample edge.
 * @param {string | Buffer} input - File path or bytes.
 * @returns {Promise<Buffer>} raw RGBA bytes, row by row.
 */
async function sample(input) {
  return sharp(input, { density: 72 }).resize(SAMPLE_EDGE, SAMPLE_EDGE, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
}

/**
 * Mean absolute difference of two images per channel, after both scale to the sample edge.
 * @param {string | Buffer} a - First image.
 * @param {string | Buffer} b - Second image.
 * @returns {Promise<number>} 0 for the same pixels, up to 255.
 */
export async function iconDifference(a, b) {
  const [left, right] = await Promise.all([sample(a), sample(b)])
  let total = 0
  for (let index = 0; index < left.length; index += 1) total += Math.abs(left[index] - right[index])
  return total / left.length
}

/**
 * Colour of one point of an image, as a fraction of its edge.
 * @param {string | Buffer} input - File path or bytes.
 * @param {number} x - Horizontal fraction, 0 to 1.
 * @param {number} y - Vertical fraction, 0 to 1.
 * @returns {Promise<string>} the colour as `#RRGGBB`.
 */
export async function iconColour(input, x, y) {
  const { data, info } = await sharp(input, { density: 72 }).resize(1024, 1024, { fit: 'fill' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true })
  const offset = (Math.round(y * (info.height - 1)) * info.width + Math.round(x * (info.width - 1))) * info.channels
  return `#${[0, 1, 2].map(channel => data[offset + channel].toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

/**
 * Whether two `#RRGGBB` colours differ by at most a tolerance in each channel.
 * @param {string} a - First colour.
 * @param {string} b - Second colour.
 * @param {number} [tolerance] - Largest difference per channel.
 * @returns {boolean} true when they match.
 */
export function sameColour(a, b, tolerance = 6) {
  return [1, 3, 5].every(at => Math.abs(Number.parseInt(a.slice(at, at + 2), 16) - Number.parseInt(b.slice(at, at + 2), 16)) <= tolerance)
}

/**
 * Check that an image shows the berberine mark: the capsule left and right of the centre, the divider at the
 * centre, and the tile above the capsule.
 * @param {string | Buffer} input - File path or bytes of a square icon.
 * @returns {Promise<readonly string[]>} one problem for each point with the wrong colour; empty when the mark shows.
 */
export async function markProblems(input) {
  const points = [
    { name: 'capsule left', x: 0.35, y: 0.5, colour: BERBERINE_MARK.capsule },
    { name: 'capsule right', x: 0.65, y: 0.5, colour: BERBERINE_MARK.capsule },
    { name: 'divider', x: 0.5, y: 0.5, colour: BERBERINE_MARK.divider },
    { name: 'tile', x: 0.5, y: 0.3, colour: BERBERINE_MARK.tile },
  ]
  const problems = []
  for (const point of points) {
    const colour = await iconColour(input, point.x, point.y)
    if (!sameColour(colour, point.colour)) problems.push(`${point.name}: ${colour}, not ${point.colour}`)
  }
  return problems
}

/**
 * Check the app icon of a built macOS app: `CFBundleIconFile` names an `.icns`, its 1024 px image is the render
 * of `resources/icon-macos.png` (electron-builder makes the `.icns` from it), and it shows the berberine mark.
 * @param {string} appPath - The built `.app` folder.
 * @param {{ CFBundleIconFile?: string }} plist - `Info.plist` of the app, as JSON.
 * @returns {Promise<readonly [name: string, ok: boolean, detail: string][]>} one entry for each check.
 */
export async function packagedIconChecks(appPath, plist) {
  const name = String(plist.CFBundleIconFile ?? '')
  const icns = join(appPath, 'Contents', 'Resources', name.endsWith('.icns') ? name : `${name}.icns`)
  if (name === '' || !existsSync(icns)) return [['CFBundleIconFile names an .icns in Resources', false, icns]]
  const iconset = join(await mkdtemp(join(tmpdir(), 'berberine-icns-')), 'icon.iconset')
  try {
    execFileSync('/usr/bin/iconutil', ['-c', 'iconset', icns, '-o', iconset])
  } catch (error) {
    return [['iconutil reads the .icns', false, String(error)]]
  }
  const largest = join(iconset, 'icon_512x512@2x.png')
  if (!existsSync(largest)) return [['the .icns has a 1024 px image', false, largest]]
  const source = fileURLToPath(new URL('../resources/icon-macos.png', import.meta.url))
  const difference = await iconDifference(largest, source)
  const problems = await markProblems(largest)
  return [
    ['the 1024 px .icns image is the render of icon-macos.png', difference < 2, `mean difference ${String(difference)}`],
    ['the .icns shows the berberine mark', problems.length === 0, problems.join('; ')],
  ]
}
