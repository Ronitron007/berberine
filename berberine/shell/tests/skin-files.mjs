import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { readSkin } from '../src/skin/load.ts'

export const SRC = fileURLToPath(new URL('../src/', import.meta.url))
export const FOLDER = `${SRC}skin/skins/`
export const loadSkin = (file) => JSON.parse(readFileSync(`${FOLDER}${file}`, 'utf8'))
export const base = loadSkin('berberine.json')
const sourcesOf = (ending) => readdirSync(`${SRC}ui`, { recursive: true }).filter((file) => ending.test(file)).map((file) => [file.replace(ending, ''), readFileSync(`${SRC}ui/${file}`, 'utf8')])
export const NAMED_PARTS = sourcesOf(/\.tsx$/)
export const PARTS = NAMED_PARTS.map(([, source]) => source)
export const PARTS_AND_SCRIPTS = sourcesOf(/\.tsx?$/).map(([, source]) => source).join('\n')
export const only = (layers) => readSkin({ version: 1, name: 'only', title: 'Only', ...layers })
export const refusals = (name, edit) => {
  const skin = structuredClone(loadSkin(`${name}.json`))
  edit(skin)
  try { readSkin(skin); return [] } catch (error) { return error.message.replace(/^skin: /, '').split('; ') }
}
