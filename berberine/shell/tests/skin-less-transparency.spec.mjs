// @vitest-environment node
import { expect, it } from 'vitest'
import { compileSkin } from '../src/skin/compile.ts'
import { readSkin } from '../src/skin/load.ts'
import { loadSkin } from './skin-files.mjs'

const LESS = compileSkin(readSkin(loadSkin('plain.json'))).split('\n').filter((line) => line.includes('prefers-reduced-transparency'))

it.each([
  ['track', 'color-mix(in srgb, var(--foreground) 9%, var(--card))'],
  ['overlay', 'color-mix(in srgb, var(--popover) 82%, var(--card))'],
])('the see-through fill of %s gets the colour that it has on a Card when a person asks for less transparency', (material, colour) => {
  expect(LESS.filter((line) => line.includes(`.brne-${material}`) && line.includes('background-color'))).toEqual([expect.stringContaining(`{ background-color: ${colour} }`)])
})
