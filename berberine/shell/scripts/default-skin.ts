import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SKIN } from '../src/skin/default.ts'
import { readSkin } from '../src/skin/load.ts'

export const defaultSkin = readSkin(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'skin', 'skins', `${DEFAULT_SKIN}.json`), 'utf8')))
