import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readSkin } from '../src/skin/load.ts'

export const SRC = join(import.meta.dirname, '../src/')
export const FOLDER = `${SRC}skin/skins/`
export const loadSkin = (file) => JSON.parse(readFileSync(`${FOLDER}${file}`, 'utf8'))
export const base = loadSkin('berberine.json')
const sourcesOf = (ending) => readdirSync(`${SRC}ui`, { recursive: true }).filter((file) => ending.test(file)).map((file) => [file.replace(ending, ''), readFileSync(`${SRC}ui/${file}`, 'utf8')])
export const NAMED_PARTS = sourcesOf(/\.tsx$/)
export const PARTS = NAMED_PARTS.map(([, source]) => source)
export const PARTS_AND_SCRIPTS = sourcesOf(/\.tsx?$/).map(([, source]) => source).join('\n')
export const placesOf = (found) => [...new Set(found.map((line) => line.split(':')[0]))]
export const about = (found, words) => found.filter((line) => line.includes(words))
export const only = (layers) => readSkin({ version: 1, name: 'only', title: 'Only', ...layers })
export const refusals = (name, edit) => {
  const skin = structuredClone(loadSkin(`${name}.json`))
  edit(skin)
  try { readSkin(skin); return [] } catch (error) { return error.message.replace(/^skin: /, '').split('; ') }
}
