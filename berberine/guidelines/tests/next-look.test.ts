import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (name: string) => readFileSync(new URL(`../look/${name}.css`, import.meta.url), 'utf8')

interface Block { head: string, body: string }

function blocksOf(css: string): Block[] {
  const blocks: Block[] = []
  let [depth, from, head] = [0, 0, '']
  for (const [at, letter] of [...css].entries()) {
    if (letter === '{') {
      if (depth === 0) [head, from] = [css.slice(from, at).trim(), at + 1]
      depth += 1
    } else if (letter === '}') {
      depth -= 1
      if (depth === 0) {
        blocks.push({ head, body: css.slice(from, at) })
        from = at + 1
      }
    }
  }
  return blocks
}

const NOT_FROM_THE_PART = ['lucide', 'cm-line', 'p-0']
const UI = new URL('../../shell/src/ui/', import.meta.url)
const parts = readdirSync(UI).filter((name) => name.endsWith('.tsx')).map((name) => ({ name, source: readFileSync(new URL(name, UI), 'utf8') }))

const pathsOf = (css: string, above = ''): string[] => blocksOf(css.replace(/[^;{}]*;/g, '')).flatMap(({ head, body }) => head.startsWith('@') ? pathsOf(body, above) : [`${above} ${head}`, ...pathsOf(body, `${above} ${head}`)])

function classesThatNoPartHas(path: string): string[] {
  const names = [...path.matchAll(/\[data-(?:brne|slot)='([^']+)'\]/g)].map(([, name]) => `"${name}"`)
  const classes = [...path.replaceAll(/'[^']*'/g, '').matchAll(/\.((?:\\.|[\w-])+)/g)].map(([, name = '']) => name.replaceAll('\\', ''))
  const files = parts.filter(({ source }) => names.some((name) => source.includes(name)))
  return classes.filter((name) => !NOT_FROM_THE_PART.includes(name) && files.length > 0 && !files.some(({ source }) => source.split(/[\s"'`]+/).includes(name))).map((name) => `${files.map((file) => file.name).join(' ')}: ${name}`)
}

const selectorsOf = (css: string): string[] => blocksOf(css).flatMap(({ head, body }) => head.startsWith('@media') ? selectorsOf(body) : head.startsWith('@keyframes') ? [] : [head])

describe('the new look', () => {
  it.each(['tokens', 'parts'])('changes nothing outside of data-kit="next" in %s.css', (name) => {
    const selectors = selectorsOf(read(name))
    expect(selectors.length).toBeGreaterThan(0)
    expect(selectors.filter((selector) => !selector.startsWith("[data-kit='next']"))).toEqual([])
  })

  it('names no class that its part lost', () => {
    expect([...new Set(pathsOf(read('parts')).flatMap(classesThatNoPartHas))]).toEqual([])
  })

  it('sets the size of a text style in the layer of the skins, so that a class of an agent wins', () => {
    const sizes = (css: string, layered = false): string[] => blocksOf(css.replace(/(?<=[{};])[^;{}]*;(?=[^{}]*\{)/g, '')).flatMap(({ head, body }) => {
      const inLayer = layered || head.startsWith('@layer brne-skin')
      if (body.includes('{')) return sizes(body, inLayer)
      return !inLayer && head.includes('.brne-text-') && /(?:font-size|line-height)\s*:/.test(body) ? [head] : []
    })
    expect(sizes(read('parts'))).toEqual([])
    expect(sizes("[data-kit='next'] { .brne-text-number { font-size: 32px; } @layer brne-skin.look { .brne-text-caption { line-height: 15px; } } }")).toEqual(['.brne-text-number'])
  })

  it('gives a guard for disabled no weight, so that hover keeps the colour of each variant', () => {
    expect(read('parts').match(/(?<!:where\():not\((?::disabled|\[data-disabled\])[^)]*\)/g)).toBeNull()
  })

  it('changes only motion when the user asked for less motion', () => {
    const calm = blocksOf(read('parts')).find(({ head }) => head.includes('prefers-reduced-motion'))
    const names = [...(calm?.body ?? '').matchAll(/(?:^|[;{])\s*([a-z-]+)\s*:[^;{}]*;/gm)].map(([, property]) => property)
    expect(new Set(names)).toEqual(new Set(['scale', 'transition']))
  })
})
