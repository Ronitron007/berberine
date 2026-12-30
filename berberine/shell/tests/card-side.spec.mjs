import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { CardHeader as ProgramCardHeader } from '../src/components/card-header.tsx'
import { CardContent, CardFooter, CardHeader } from '../src/ui/card.tsx'

const sidesOf = (element) => {
  const drawn = new DOMParser().parseFromString(renderToStaticMarkup(element), 'text/html')
  return [...drawn.querySelector('[data-slot^="card-"]').classList].filter((one) => one.startsWith('px-'))
}

it('the title, the body, and the foot of a card keep the same space at the sides', () => {
  const body = sidesOf(h(CardContent))
  expect(body).toHaveLength(1)
  expect(sidesOf(h(CardHeader))).toEqual(body)
  expect(sidesOf(h(CardFooter))).toEqual(body)
})

it('the title of a card in a program adds no space, because that card has its own', () => {
  expect(sidesOf(h(ProgramCardHeader.component, { props: { title: 'Tasks' } }))).toContain('px-0')
})
