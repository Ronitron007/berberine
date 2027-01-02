import { compileSkin, type Mix, wear } from '../../shell/src/skin/compile.ts'
import { type Layer, LAYERS, type Skin } from '../../shell/src/skin/contract.ts'
import { readSkin } from '../../shell/src/skin/load.ts'

export const BASE = 'berberine'
export const SAME = 'same'
const files = import.meta.glob('../../shell/src/skin/skins/*.json', { eager: true, import: 'default' })
export const SKINS: Skin[] = Object.values(files).map(readSkin).sort((a, b) => Number(b.name === BASE) - Number(a.name === BASE) || a.title.localeCompare(b.title))
export const LAYER_TITLES: Record<Layer, string> = { colours: 'Colours', surface: 'Surface', shape: 'Shape', type: 'Type', motion: 'Motion', arrangement: 'Arrangement' }

export type Choice = { skin: string } & Record<Layer, string>

const sheet = document.createElement('style')
sheet.dataset['skins'] = ''
sheet.textContent = SKINS.filter((skin) => skin.name !== BASE).map(compileSkin).join('\n')

export const choiceOf = (globals: Record<string, unknown>) => Object.fromEntries((['skin', ...LAYERS] as const).map((name) => [name, String(globals[name] ?? SAME)])) as Choice

export function applySkin(choice: Choice): void {
  if (!sheet.isConnected) document.head.append(sheet)
  const mix: Mix = {}
  for (const layer of LAYERS) {
    const name = choice[layer] === SAME ? choice.skin : choice[layer]
    if (!SKINS.some((skin) => skin.name === name)) throw new Error(`Storybook knows no skin with the name ${name}. Start it again after a new skin file`)
    mix[layer] = name
  }
  wear(document.documentElement, mix)
}

export function atOnce(change: () => void): void {
  const { documentElement: page } = document
  page.dataset['skinChanges'] = ''
  try {
    change()
    page.getBoundingClientRect()
  } finally {
    delete page.dataset['skinChanges']
  }
}
