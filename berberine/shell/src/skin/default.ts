import { attribute, compileSkin, SKIN_LAYER, skinTokens } from './compile.ts'
import { LAYERS, type Skin } from './contract.ts'
import { type Mode } from './measure.ts'
import { compileOldPage, OLD_PAGE } from './old-page.ts'

export const DEFAULT_SKIN = 'plain'
const SHEET = 'skin.css'
const OLD_PAGE_SHEET = 'skin-old-page.css'
const PAGES = '/widget/'

export const sheetsOf = (skin: Skin): Record<string, string> => ({ [SHEET]: compileSkin(skin), [OLD_PAGE_SHEET]: compileOldPage(skin) })

export function contractOf({ name, colours }: Skin, today: Record<Mode, Record<string, string>>) {
  if (colours === undefined) throw new Error(`skin: the default skin ${name} needs colours`)
  const tokens = (mode: Mode) => ({ ...today[mode], ...Object.fromEntries(skinTokens(colours[mode])) })
  return {
    name,
    marks: LAYERS.map(attribute),
    sheet: `${PAGES}${SHEET}`,
    oldPage: { lacks: SKIN_LAYER, mark: OLD_PAGE, sheet: `${PAGES}${OLD_PAGE_SHEET}` },
    light: tokens('light'),
    dark: tokens('dark'),
  }
}
