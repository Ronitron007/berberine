import { act, createElement as h } from 'react'
import { createLibrary, defineComponent, Renderer } from '@openuidev/react-lang'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { mountWidget } from '@berberine/widget-kit'

const CATALOG = 'fade-check@1'
const PROGRAM = 'root = Line(q.text)\nq = Query("read", {}, {text: "no answer yet"})'

const Line = defineComponent({
  name: 'Line', description: 'One line.', props: z.object({ text: z.string() }),
  component: ({ props }) => h('p', { 'data-brne': 'line' }, props.text),
})
const library = createLibrary({ root: 'Line', components: [Line] })
const child = ({ root, children }) => h(Renderer.Root, { ...root, library }, children)

let waiting
let stream

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  waiting = []
  vi.stubGlobal('EventSource', class {
    constructor() { stream = this }
    close() {}
  })
  vi.stubGlobal('fetch', async (url) => {
    if (String(url).endsWith('/program')) return Response.json({ rev: 1, text: PROGRAM, catalog: CATALOG })
    return new Promise((settle) => { waiting.push((text) => { settle(Response.json({ ok: true, result: { text } })) }) })
  })
  history.replaceState(null, '', '?slug=fade-check')
  document.body.innerHTML = '<div id="root"></div>'
})
afterEach(async () => {
  await frame({ type: 'removed' })
  vi.unstubAllGlobals()
})

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 0) }) })
async function frame(message) {
  await act(async () => { stream.onmessage({ data: JSON.stringify(message) }) })
  await settle()
}
async function answer(text) {
  await act(async () => { waiting.shift()(text) })
  await settle()
}

const line = () => document.querySelector('[data-brne=line]')
function seenOpacity() {
  let opacity = 1
  for (let node = line(); node !== null; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity || 1)
  return opacity
}

it('keeps the opacity of the content while a change frame reads the query again', async () => {
  await act(async () => { mountWidget({ catalog: CATALOG, child }) })
  await settle()
  await frame({ type: 'hello', rev: 1, programRev: 1 })
  await answer('first')
  expect(line().textContent).toBe('first')
  const atRest = seenOpacity()

  await frame({ type: 'data', rev: 2 })
  expect(waiting).toHaveLength(1)
  expect(line().closest('[aria-busy]').getAttribute('aria-busy')).toBe('true')
  expect(line().textContent).toBe('first')
  expect(seenOpacity()).toBe(atRest)

  await answer('second')
  expect(line().textContent).toBe('second')
  expect(seenOpacity()).toBe(atRest)
})
