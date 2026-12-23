import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

export const BERBERINE_MARK = Object.freeze({ tile: '#1A1A1D', capsule: '#FFC41F', divider: '#0A0A0B' })

const SAMPLE_EDGE = 64

async function sample(input) {
  return sharp(input, { density: 72 }).resize(SAMPLE_EDGE, SAMPLE_EDGE, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
}

export async function iconDifference(a, b) {
  const [left, right] = await Promise.all([sample(a), sample(b)])
  let total = 0
  for (let index = 0; index < left.length; index += 1) total += Math.abs(left[index] - right[index])
  return total / left.length
}

export async function iconColour(input, x, y) {
  const { data, info } = await sharp(input, { density: 72 }).resize(1024, 1024, { fit: 'fill' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true })
  const offset = (Math.round(y * (info.height - 1)) * info.width + Math.round(x * (info.width - 1))) * info.channels
  return `#${[0, 1, 2].map(channel => data[offset + channel].toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

export function sameColour(a, b, tolerance = 6) {
  return [1, 3, 5].every(at => Math.abs(Number.parseInt(a.slice(at, at + 2), 16) - Number.parseInt(b.slice(at, at + 2), 16)) <= tolerance)
}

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
