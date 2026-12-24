import { act, createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ImageUpload } from '../src/ui/image-upload.tsx'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ'
let pngOf = () => PNG
let size = { width: 40, height: 20 }
let canvases = []
let fills = []
let root = null

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  pngOf = () => PNG
  size = { width: 40, height: 20 }
  canvases = []
  fills = []
  vi.stubGlobal('createImageBitmap', (file) => file.name.startsWith('broken') ? Promise.reject(new Error('no image')) : Promise.resolve({ ...size, close: () => {} }))
  Element.prototype.checkVisibility = () => true
  Element.prototype.getAnimations = () => []
  HTMLCanvasElement.prototype.getContext = function getContext() {
    canvases.push(this)
    return { fillRect(...box) { fills.push([this.fillStyle, ...box]) }, drawImage: () => {} }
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

const bare = ({ src: _src, ...image }) => image

function host(start = []) {
  const answers = []
  const page = { images: start, sent: [], load: undefined, props: {}, see: () => {}, refresh: () => act(async () => { page.see(page.images) }) }
  page.answer = (result = { ok: true }) => act(async () => { answers.shift()(result) })
  page.apply = ({ added, removed }) => { page.images = [...page.images, ...added.map(bare)].filter((one) => !removed.includes(one.id)) }
  page.save = (change) => new Promise((done) => {
    page.sent.push({ added: change.added.map((one) => one.name), removed: change.removed })
    answers.push((result) => {
      if (result.ok) page.apply(change)
      done(result)
    })
  })
  page.Page = function Page() {
    const [value, setValue] = useState(start)
    page.see = setValue
    return h(ImageUpload, { label: 'Kept', value, save: page.save, load: page.load, ...page.props })
  }
  return page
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
  await paste(part('Shots').querySelector('button'), [file('notes.pdf', 'application/pdf')])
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
  await press('Remove image 2 of 2, b.png')
  await paste(document.body, [file('f.png'), file('g.png'), file('h.png')])
  expect(names('Shots')).toEqual(['a.png', 'f.png'])
  expect(problem('Shots')).toBe('Only 2 images fit here, so 2 were left out.')
})

it('takes two pastes of one moment, up to the limit', async () => {
  await show(h(ImageUpload, { label: 'Shots', max: 3 }))
  await act(async () => { for (const pair of [['a.png', 'b.png'], ['c.png', 'd.png']]) document.body.dispatchEvent(pasteOf(pair.map((name) => file(name)))) })
  await settle()
  expect(names('Shots')).toEqual(['a.png', 'b.png', 'c.png'])
  expect(problem('Shots')).toBe('Only 3 images fit here, so 1 was left out.')
})

it('leaves a paste with no image to the rest of the page', async () => {
  await show(h(ImageUpload, { label: 'Shots' }))
  const seen = vi.fn()
  document.body.addEventListener('paste', seen, { once: true })
  expect((await paste(document.body, [file('notes.pdf', 'application/pdf')])).defaultPrevented).toBe(false)
  expect(seen).toHaveBeenCalledOnce()
  expect(problem('Shots')).toBeUndefined()
})

it('gives the page the whole list, with each big picture made small, and a heavy png as a jpeg on white', async () => {
  const onValueChange = vi.fn()
  await show(h(ImageUpload, { label: 'Shots', onValueChange }))
  await paste(document.body, [file('small.png')])
  expect(fills).toEqual([])
  size = { width: 5000, height: 2500 }
  pngOf = () => `data:image/png;base64,${'A'.repeat(1_600_000)}`
  await paste(document.body, [file('big.png')])
  expect(onValueChange.mock.calls.at(-1)[0]).toEqual([
    { id: expect.stringMatching(/^[0-9a-f]{32}\.png$/u), name: 'small.png', width: 40, height: 20, src: PNG },
    { id: expect.stringMatching(/^[0-9a-f]{32}\.jpg$/u), name: 'big.png', width: 2000, height: 1000, src: JPEG },
  ])
  expect(canvases.slice(1).every((canvas) => canvas.width === 2000 && canvas.height === 1000)).toBe(true)
  expect(fills).toEqual([['#fff', 0, 0, 2000, 1000]])
})

it('shows no control that adds or removes while it is off', async () => {
  await show(h(ImageUpload, { label: 'Off', disabled: true, value: [{ ...stored('a', 'a.png'), src: PNG }] }))
  expect([...part('Off').querySelectorAll('button')].map((one) => one.getAttribute('aria-label'))).toEqual(['Show image 1 of 1, a.png'])
})

it('sends each of three quick adds alone, and an old list of the host hides and drops none', async () => {
  const page = host()
  await show(h(page.Page))
  for (const name of ['a.png', 'b.png']) await paste(document.body, [file(name)])
  await page.answer()
  const old = page.images
  await page.answer()
  await act(async () => { page.see(old) })
  expect(names('Kept')).toEqual(['a.png', 'b.png'])
  await paste(document.body, [file('c.png')])
  await page.answer()
  expect(names('Kept')).toEqual(['a.png', 'b.png', 'c.png'])
  await page.refresh()
  expect(names('Kept')).toEqual(['a.png', 'b.png', 'c.png'])
  expect(page.images.map((one) => one.name)).toEqual(['a.png', 'b.png', 'c.png'])
  expect(page.sent.map(({ added }) => added)).toEqual([['a.png'], ['b.png'], ['c.png']])
})

it('hides a removed image also while an old list of the host still has it', async () => {
  const page = host(['a', 'b', 'c'].map((one) => stored(one, `${one}.png`)))
  await show(h(page.Page))
  await act(async () => { named('Remove image 1 of 3, a.png').click(); named('Remove image 2 of 3, b.png').click() })
  expect(names('Kept')).toEqual(['c.png'])
  await page.answer()
  const old = page.images
  await page.answer()
  await act(async () => { page.see([...old]) })
  expect(names('Kept')).toEqual(['c.png'])
  await page.refresh()
  expect(names('Kept')).toEqual(['c.png'])
  expect(page.sent.map(({ removed }) => removed)).toEqual([[stored('a').id], [stored('b').id]])
})

it('removes an image whose add still runs, and does not show it again', async () => {
  const page = host()
  await show(h(page.Page))
  await paste(document.body, [file('a.png')])
  await press('Remove image 1 of 1, a.png')
  expect(page.sent).toHaveLength(1)
  await page.answer()
  expect(page.sent).toHaveLength(2)
  const old = page.images
  await page.answer()
  expect(names('Kept')).toEqual([])
  await act(async () => { page.see(old) })
  expect(names('Kept')).toEqual([])
  await page.refresh()
  expect(names('Kept')).toEqual([])
  expect(page.images).toEqual([])
})

it('keeps what an agent added and removed while a person adds', async () => {
  const page = host([stored('a', 'a.png')])
  await show(h(page.Page))
  await paste(document.body, [file('mine.png')])
  page.images = [stored('b', 'agent.png')]
  await page.refresh()
  expect(names('Kept')).toEqual(['agent.png', 'mine.png'])
  await page.answer()
  await page.refresh()
  expect(names('Kept')).toEqual(['agent.png', 'mine.png'])
  page.images = [stored('b', 'agent.png')]
  await page.refresh()
  expect(names('Kept')).toEqual(['agent.png'])
})

it('takes back only the add that the host refuses, and shows its message', async () => {
  const page = host()
  await show(h(page.Page))
  for (const name of ['bad.png', 'good.png']) await paste(document.body, [file(name)])
  await page.answer({ ok: false, message: 'The disk is full.' })
  expect(names('Kept')).toEqual(['good.png'])
  expect(problem('Kept')).toBe('The disk is full.')
  await page.answer()
  await page.refresh()
  expect(names('Kept')).toEqual(['good.png'])
  expect(page.sent.map(({ added }) => added)).toEqual([['bad.png'], ['good.png']])
  vi.useFakeTimers()
  await press('Remove image 1 of 1, good.png')
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  expect(problem('Kept')).toBe('The disk is full.')
  await page.answer({ ok: false, message: 'The host is busy.' })
  await act(async () => { await vi.advanceTimersByTimeAsync(9000) })
  expect(problem('Kept')).toBe('The host is busy.')
  await press('Remove image 1 of 1, good.png')
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  expect(problem('Kept')).toBeUndefined()
})

it('shows a removed image again when the host refuses, also when the call throws', async () => {
  await show(h(ImageUpload, { label: 'Kept', value: [stored('a', 'old.png')], save: () => Promise.reject(new Error('No host.')) }))
  await press('Remove image 1 of 1, old.png')
  await settle()
  expect(names('Kept')).toEqual(['old.png'])
  expect(problem('Kept')).toBe('No host.')
})

it('keeps the saved images itself when the page gives no list', async () => {
  const page = host()
  await show(h(ImageUpload, { label: 'Own', save: page.save }))
  await paste(document.body, [file('a.png')])
  vi.useFakeTimers()
  await page.answer()
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
  expect(names('Own')).toEqual(['a.png'])
  await press('Remove image 1 of 1, a.png')
  await page.answer({ ok: false, message: 'No.' })
  expect(names('Own')).toEqual(['a.png'])
})

it('shows an image one time when the host has only one of two that came together', async () => {
  const page = host()
  await show(h(page.Page))
  await paste(document.body, [file('a.png'), file('b.png')])
  await page.answer()
  page.images = page.images.slice(0, 1)
  await page.refresh()
  expect(names('Kept')).toEqual(['a.png', 'b.png'])
})

it('lets go of a saved image that the list of the host never has', async () => {
  const page = host()
  await show(h(page.Page))
  await paste(document.body, [file('a.png')])
  vi.useFakeTimers()
  await page.answer()
  await act(async () => { await vi.advanceTimersByTimeAsync(9000) })
  expect(names('Kept')).toEqual(['a.png'])
  await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
  expect(names('Kept')).toEqual([])
})

it('keeps the picture of a new image on screen, and asks load only for a stored one', async () => {
  const page = host([stored('a', 'old.png')])
  page.load = vi.fn(() => Promise.resolve({ ok: true, result: JPEG }))
  await show(h(page.Page))
  await paste(document.body, [file('new.png')])
  await page.answer()
  await page.refresh()
  await settle()
  expect([...part('Kept').querySelectorAll('img')].map((one) => one.src)).toEqual([JPEG, PNG])
  await press('Show image 1 of 2, old.png')
  await settle()
  expect(page.load.mock.calls.map(([image]) => image.name)).toEqual(['old.png'])
})

it('loads a picture again after a load that failed or threw', async () => {
  vi.useFakeTimers()
  const load = vi.fn().mockResolvedValueOnce({ ok: false, message: 'busy' }).mockRejectedValueOnce(new Error('down')).mockResolvedValue({ ok: true, result: JPEG })
  await show(h(ImageUpload, { label: 'Kept', value: [stored('a', 'old.png')], load }))
  await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
  expect(part('Kept').querySelector('img')?.src).toBe(JPEG)
  expect(load).toHaveBeenCalledTimes(3)
})

it('says that an image is gone after three loads, and asks one more time when a person opens it', async () => {
  vi.useFakeTimers()
  const load = vi.fn(() => Promise.resolve({ ok: false, message: 'gone' }))
  await show(h(ImageUpload, { label: 'Kept', value: [stored('a', 'old.png')], load }))
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
  expect(load).toHaveBeenCalledTimes(3)
  const again = Promise.withResolvers()
  load.mockReturnValue(again.promise)
  await press('Show image 1 of 1, old.png')
  expect(load).toHaveBeenCalledTimes(4)
  await act(async () => { again.resolve({ ok: true, result: JPEG }) })
  expect(part('Kept').querySelector('img')?.src).toBe(JPEG)
  expect(document.querySelector('[data-brne=image-upload-view] img')?.src).toBe(JPEG)
})

it('says in the large view that an image is gone', async () => {
  await show(h(ImageUpload, { label: 'Kept', value: [stored('a', 'old.png')] }))
  await press('Show image 1 of 1, old.png')
  expect(document.querySelector('[data-brne=image-upload-view]').textContent).toContain('This image is gone.')
})

it('asks no more for the picture of an image that left the list', async () => {
  vi.useFakeTimers()
  const page = host([stored('a', 'old.png')])
  page.load = vi.fn(() => Promise.resolve({ ok: false, message: 'gone' }))
  await show(h(page.Page))
  page.images = []
  await page.refresh()
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
  expect(page.load).toHaveBeenCalledTimes(1)
})
