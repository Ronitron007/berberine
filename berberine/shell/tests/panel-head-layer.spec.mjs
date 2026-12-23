// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../src/main-widget/main.css', import.meta.url), 'utf8')

function layers(selector) {
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, name]) => name.replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(selector))
    .flatMap(([, , body]) => [...body.matchAll(/z-index:\s*(-?\d+)/g)].map((match) => Number(match[1])))
}

it('keeps the head of the panel above each row that scrolls under it', () => {
  const [head] = layers('.brnem-panel-head')
  const rows = layers('.brnem-face')
  expect(rows.length).toBeGreaterThan(0)
  expect(head).toBeGreaterThan(Math.max(...rows))
})
