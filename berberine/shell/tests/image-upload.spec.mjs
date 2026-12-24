import { act, createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ImageUpload } from '../src/ui/image-upload.tsx'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ'
let pngOf = () => PNG
let size = { width: 40, height: 20 }
let canvases = []
let root = null

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  pngOf = () => PNG
  size = { width: 40, height: 20 }
  canvases = []
  vi.stubGlobal('createImageBitmap', (file) => file.name.startsWith('broken') ? Promise.reject(new Error('no image')) : Promise.resolve({ ...size, close: () => {} }))
  Element.prototype.checkVisibility = () => true
  HTMLCanvasElement.prototype.getContext = function getContext() {
    canvases.push(this)
    return { fillRect: () => {}, drawImage: () => {} }
  }
  HTMLCanvasElement.prototype.toDataURL = (type) => type === 'image/png' ? pngOf() : JPEG
})

afterEach(async () => {
  await act(async () => { root?.unmount() })
  root = null
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 20) }) })

async function show(...children) {
  const container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  await act(async () => { root.render(h('main', null, ...children)) })
}

const file = (name = 'bug.png', type = 'image/png') => new File(['x'], name, { type })
const part = (label) => [...document.querySelectorAll('[data-brne=image-upload]')].find((one) => document.getElementById(one.getAttribute('aria-labelledby')).textContent === label)
const names = (label) => [...part(label).querySelectorAll('[data-brne=image-upload-image] button[title]')].map((one) => one.title)
const problem = (label) => part(label).querySelector('[role=alert]')?.textContent
const named = (name) => [...document.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') ?? one.textContent) === name)
const press = async (name) => { await act(async () => { named(name).focus(); named(name).click() }) }

function pasteOf(files, text = '') {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  event.clipboardData = { files, items: files.map((one) => ({ kind: 'file', type: one.type, getAsFile: () => one })), types: ['Files'], getData: (type) => type === 'text/plain' ? text : '' }
  return event
}

async function paste(target, files, text) {
  const event = pasteOf(files, text)
  await act(async () => { target.dispatchEvent(event) })
  await settle()
  return event
}

function Kept({ answer, onSent, start = [], ...props }) {
  const [images, setImages] = useState(start)
  return h(ImageUpload, {
    label: 'Kept',
    value: images,
    onValueChange: async (next) => {
      onSent?.(next)
      const result = await answer?.(next) ?? { ok: true }
      if (result.ok) setImages(next.map(({ src: _src, ...image }) => image))
      return result
    },
    ...props,
  })
}
const stored = (id, name) => ({ id: `${id.repeat(32)}.png`, name, width: 40, height: 20 })

it('adds a pasted picture, shows it, and removes it, with no state in the page', async () => {
  await show(h(ImageUpload, { label: 'Shots' }))
  const event = await paste(document.body, [file()])
  expect(event.defaultPrevented).toBe(true)
  expect(names('Shots')).toEqual(['bug.png'])
  expect(part('Shots').querySelector('img').src).toBe(PNG)
  await press('Remove image 1 of 1, bug.png')
  await settle()
  expect(names('Shots')).toEqual([])
  expect(document.activeElement.textContent).toContain('Add images')
})

it('leaves a paste with text to the page, also inside the part', async () => {
  await show(h('textarea', null), h(ImageUpload, { label: 'Shots' }))
  for (const target of [document.querySelector('textarea'), part('Shots').querySelector('button')]) {
    const event = await paste(target, [file()], 'Some words')
    expect(event.defaultPrevented).toBe(false)
    expect(names('Shots')).toEqual([])
  }
  await paste(document.querySelector('textarea'), [file()], 'bug.png')
  expect(names('Shots')).toEqual([])
  await paste(document.body, [file()], 'bug.png')
  expect(names('Shots')).toEqual(['bug.png'])
})

it('gives a paste to one part only: the one next to the focus, and else the first that is on', async () => {
  await show(
    h(ImageUpload, { label: 'Off', disabled: true }),
    h('section', null, h(ImageUpload, { label: 'One' })),
    h('section', null, h('textarea', null), h(ImageUpload, { label: 'Two' })),
  )
  await paste(document.querySelector('textarea'), [file('two.png')])
  await paste(part('Two').querySelector('button'), [file('three.png')])
  await paste(document.body, [file('one.png')])
  expect([names('Off'), names('One'), names('Two')]).toEqual([[], ['one.png'], ['two.png', 'three.png']])
})

it('says in one sentence why a file does not get in', async () => {
  await show(h(ImageUpload, { label: 'Shots', max: 2 }))
  await paste(document.body, [file('notes.pdf', 'application/pdf')])
  expect(problem('Shots')).toBe('“notes.pdf” can’t be shown here, so use a PNG or JPEG image.')
  await paste(document.body, [file('broken.png')])
  expect(problem('Shots')).toBe('“broken.png” can’t be shown here, so use a PNG or JPEG image.')
  const big = file('big.png')
  Object.defineProperty(big, 'size', { value: 31_000_000 })
  await paste(document.body, [big])
  expect(problem('Shots')).toBe('“big.png” is too big, so use an image of up to 30 MB.')
  await paste(document.body, [file('a.png'), file('b.png'), file('c.png')])
  expect(names('Shots')).toEqual(['a.png', 'b.png'])
  expect(problem('Shots')).toBe('Only 2 images fit here, so 1 was left out.')
  expect(named('Add images')).toBeUndefined()
  await paste(document.body, [file('d.png'), file('e.png')])
  expect(names('Shots')).toEqual(['a.png', 'b.png'])
  expect(problem('Shots')).toBe('Only 2 images fit here, so 2 were left out.')
})

it('makes a big picture small before it goes to the host, and a heavy png a jpeg', async () => {
  const onSent = vi.fn()
  size = { width: 5000, height: 2500 }
  pngOf = () => `data:image/png;base64,${'A'.repeat(1_600_000)}`
  await show(h(Kept, { onSent }))
  await paste(document.body, [file()])
  expect(onSent.mock.calls[0][0]).toEqual([{ id: expect.stringMatching(/^[0-9a-f]{32}\.jpg$/u), name: 'bug.png', width: 2000, height: 1000, src: JPEG }])
  expect(canvases.every((canvas) => canvas.width === 2000 && canvas.height === 1000)).toBe(true)
})

it('keeps the picture on screen while the host saves it, and asks load only for a stored image', async () => {
  const saving = Promise.withResolvers()
  const load = vi.fn(() => Promise.resolve({ ok: true, result: JPEG }))
  await show(h(Kept, { start: [stored('a', 'old.png')], answer: () => saving.promise, load }))
  await settle()
  await paste(document.body, [file('new.png')])
  expect(names('Kept')).toEqual(['old.png', 'new.png'])
  await act(async () => { saving.resolve({ ok: true }) })
  await settle()
  expect([...part('Kept').querySelectorAll('img')].map((one) => one.src)).toEqual([JPEG, PNG])
  expect(load.mock.calls.map(([image]) => image.name)).toEqual(['old.png'])
})

it('takes back a change that the host refuses, and shows its message', async () => {
  await show(h(Kept, { start: [stored('a', 'old.png')], answer: () => Promise.resolve({ ok: false, message: 'The disk is full.' }) }))
  await paste(document.body, [file('new.png')])
  expect(names('Kept')).toEqual(['old.png'])
  expect(problem('Kept')).toBe('The disk is full.')
  await press('Remove image 1 of 1, old.png')
  await settle()
  expect(names('Kept')).toEqual(['old.png'])
})

it('takes back a refused change also when it keeps the images itself, and does not send it again', async () => {
  const onValueChange = vi.fn((images) => Promise.resolve(images.some((one) => one.name === 'bad.png') ? { ok: false, message: 'No.' } : { ok: true }))
  await show(h(ImageUpload, { label: 'Own', onValueChange }))
  await act(async () => { for (const name of ['bad.png', 'good.png']) document.body.dispatchEvent(pasteOf([file(name)])) })
  await settle()
  expect(names('Own')).toEqual(['good.png'])
  expect(onValueChange.mock.calls.map(([images]) => images.map((one) => one.name))).toEqual([['bad.png'], ['good.png']])
})

it('sends two quick changes one after the other, each with the whole list', async () => {
  const onSent = vi.fn()
  await show(h(Kept, { start: [stored('a', 'a.png'), stored('b', 'b.png'), stored('c', 'c.png')], onSent, answer: () => new Promise((done) => { setTimeout(() => { done({ ok: true }) }, 5) }) }))
  await act(async () => { named('Remove image 1 of 3, a.png').click(); named('Remove image 2 of 3, b.png').click() })
  await settle()
  await settle()
  expect(onSent.mock.calls.map(([images]) => images.map((one) => one.name))).toEqual([['b.png', 'c.png'], ['c.png']])
  expect(names('Kept')).toEqual(['c.png'])
})

it('says that an image is gone when its file can not be read', async () => {
  await show(h(Kept, { start: [stored('a', 'old.png')], load: () => Promise.resolve({ ok: false, message: 'gone' }) }))
  await settle()
  expect(part('Kept').querySelector('img')).toBeNull()
  await press('Show image 1 of 1, old.png')
  expect(document.querySelector('[data-brne=image-upload-view]').textContent).toContain('This image is gone.')
})
