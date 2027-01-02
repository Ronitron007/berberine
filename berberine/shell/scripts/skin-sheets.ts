import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sheetsOf } from '../src/skin/default.ts'
import { defaultSkin } from './default-skin.ts'

const OUT = join(import.meta.dirname, '..', 'dist', 'widget')
for (const [name, sheet] of Object.entries(sheetsOf(defaultSkin))) {
  writeFileSync(join(OUT, name), sheet)
  console.log(`skin-sheets: wrote ${name} (${String(sheet.length)} characters) into ${OUT}`)
}
