import { readFileSync } from 'node:fs'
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

const selectorsOf = (css: string): string[] => blocksOf(css).flatMap(({ head, body }) => head.startsWith('@media') ? selectorsOf(body) : head.startsWith('@keyframes') ? [] : [head])

describe('the new look', () => {
  it.each(['tokens', 'parts'])('changes nothing outside of data-kit="next" in %s.css', (name) => {
    const selectors = selectorsOf(read(name))
    expect(selectors.length).toBeGreaterThan(0)
    expect(selectors.filter((selector) => !selector.startsWith("[data-kit='next']"))).toEqual([])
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
