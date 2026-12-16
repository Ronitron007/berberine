// @vitest-environment node
/**
 * The head of the panel (`main_widget.panel`) sticks to the top, and the rows of the Widgets tab scroll under it. A row
 * comes later in the page, so a row with the same layer draws over the head.
 */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('../src/main-widget/main.css', import.meta.url), 'utf8')

/** Each `z-index` of the rules whose selector starts with `selector`. */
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
