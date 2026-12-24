import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function writtenLines(home, name) {
  const folder = join(home, 'berberine', name)
  const text = () => readdirSync(folder).sort().map((file) => readFileSync(join(folder, file), 'utf8')).join('')
  const lines = () => text().split('\n').filter((line) => line !== '').map((line) => JSON.parse(line))
  return { folder, text, lines }
}
