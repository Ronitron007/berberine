import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { __unstable__loadDesignSystem } from 'tailwindcss'
import { expect, it } from 'vitest'
import { CardHeader as ProgramCardHeader } from '../src/components/card-header.tsx'
import { CardContent, CardFooter, CardHeader } from '../src/ui/card.tsx'

const system = await __unstable__loadDesignSystem('@theme { --spacing: 0.25rem; }')

function sideThatWins(element) {
  const drawn = new DOMParser().parseFromString(renderToStaticMarkup(element), 'text/html')
  const spaces = [...drawn.querySelector('[data-slot^="card-"]').classList].filter((one) => /^p[xlrse]?-/u.test(one))
  return system.getClassOrder(spaces).reduce((last, one) => (one[1] !== null && one[1] > last[1] ? one : last), ['', -1n])[0]
}

it('the title, the body, and the foot of a card keep the same space at the sides', () => {
  const body = sideThatWins(h(CardContent))
  expect(body).toContain('--brne-card-side')
  expect(sideThatWins(h(CardHeader))).toBe(body)
  expect(sideThatWins(h(CardFooter))).toBe(body)
})

it('a page and a program can take the space at the sides of a title away', () => {
  expect(sideThatWins(h(CardHeader, { className: 'px-0' }))).toBe('px-0')
  expect(sideThatWins(h(ProgramCardHeader.component, { props: { title: 'Tasks' } }))).toBe('px-0')
})
