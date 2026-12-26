// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRenderer, threeLibrary, type ThreeRenderer } from '../widget/seed/scene-slot/page/vendor/scene.js'

interface Size { width: number, height: number }
interface Box { left: number, right: number, top: number, bottom: number }
interface Tag extends Box { text: string }

const TAG_HEIGHT = 26
const SLOW_FRAME_MS = 100
const FRAMES_TO_REST = 1000

const tagWidth = (text: string): number => text.length * 8 + 20

let picture: Size
let frames: FrameRequestCallback[]
let now: number
let renderer: ThreeRenderer | undefined

const rectOf = ({ width, height }: Size) => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) })

beforeEach(() => {
  frames = []
  now = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly tell: (entries: { contentRect: Size }[]) => void) {}
    observe() { frames.push(() => { this.tell([{ contentRect: picture }]) }) }
    unobserve() {}
    disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => rectOf(picture))
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(TAG_HEIGHT)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return tagWidth(this.textContent) })
})

afterEach(() => {
  renderer?.dispose()
  renderer = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const noGpu = () => ({ canvas: document.createElement('canvas'), setSize() {}, renderViewport() {}, clear() {}, dispose() {} })

async function toRest(afterFrame = () => {}): Promise<void> {
  for (let count = 0; count < FRAMES_TO_REST; count++) {
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    if (frames.length === 0) return
    now += SLOW_FRAME_MS
    for (const run of frames.splice(0)) run(now)
    afterFrame()
  }
  throw new Error('the drawing does not come to rest')
}

async function draw(size: Size, program: string): Promise<void> {
  picture = size
  const host = document.createElement('div')
  document.body.append(host)
  const options = { library: threeLibrary, fontUrl: null, gpu: noGpu() }
  renderer = createRenderer(host, options)
  renderer.update(program, false)
  await toRest()
}

const numbers = (text: string): number[] => [...text.matchAll(/-?[\d.]+(?:e-?\d+)?/g)].map(Number)

function tags(): Tag[] {
  return [...document.querySelectorAll<HTMLElement>('.oui3-label')].filter((one) => !one.hidden).map((one) => {
    const tag = one.querySelector<HTMLElement>('.oui3-label-tag')!
    const [dotX, dotY] = numbers(one.style.transform).slice(2, 4) as [number, number]
    const [shiftX, shiftY] = numbers(tag.style.transform) as [number, number]
    const width = tagWidth(tag.textContent)
    const left = dotX + Number.parseFloat(tag.style.left) + (shiftX / 100) * width
    const top = dotY + Number.parseFloat(tag.style.top) + (shiftY / 100) * TAG_HEIGHT
    return { text: tag.textContent, left, right: left + width, top, bottom: top + TAG_HEIGHT }
  })
}

const cutOff = (): string[] => tags().filter((tag) => tag.left < 0 || tag.top < 0 || tag.right > picture.width || tag.bottom > picture.height).map((tag) => tag.text)

function covered(): string[] {
  const all = tags()
  return all.flatMap((a, at) => all.slice(at + 1).filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).map((b) => `${a.text} and ${b.text}`))
}

async function slideTo(end: 'min' | 'max', afterFrame?: () => void): Promise<void> {
  for (const slider of document.querySelectorAll<HTMLInputElement>('input[type=range]')) {
    slider.value = slider[end]
    slider.dispatchEvent(new Event('input', { bubbles: true }))
  }
  await toRest(afterFrame)
}

const tower = `$lift = 1
root = Stack([fig, Slider("lift", 0, 4, 0.1, $lift, "Lift")])
fig = Figure("Tower", [mast, foot, cap, arm, door, a, b, c, d])
mast = Box([1, 4, 1], [0, 0, 0], "steel")
foot = Box([2, 0.3, 2], [0, -2, 0], "steel")
cap = Box([1.4, 0.3, 1.4], [0, 2 + $lift, 0], "steel")
arm = Box([2, 0.2, 0.2], [1.5, $lift, 0], "steel")
door = Box([0.3, 0.6, 0.1], [-0.2, -1.6, 0.5], "steel")
a = Label(cap, "Cap of the tower", {side: "above"})
b = Label(foot, "Foot", {side: "below"})
c = Label(door, "Door at the ground", {side: "left"})
d = Label(arm, "Arm that lifts", {side: "right"})`

const row = (side: string) => `root = Stack([fig])
fig = Figure("Row", [parts, ${[0, 1, 2, 3, 4, 5].map((at) => `p${String(at)}, l${String(at)}`).join(', ')}])
parts = Box([0.2, 4, 0.2], [0, 0, 0], "steel")
${[0, 1, 2, 3, 4, 5].map((at) => `p${String(at)} = Box([0.2, 0.1, 0.2], [0.3, ${side === 'top' ? String(1.95 - at * 0.05) : String(-1.95 + at * 0.05)}, 0], "steel")\nl${String(at)} = Label(p${String(at)}, "Part ${String(at)}", {side: "right"})`).join('\n')}`

const farApart = (side: string, at: (along: string) => string, bar: string) => `$out = 0
root = Stack([fig, Slider("out", 0, 6, 0.1, $out, "Out")])
fig = Figure("Far apart", [bar, one, two, a, b])
bar = Box(${bar}, [0, 0, 0], "steel")
one = Box([0.5, 0.5, 0.5], ${at('3.1')}, "steel")
two = Box([0.5, 0.5, 0.5], ${at('-3.1 - $out')}, "steel")
a = Label(one, "Front engine", {side: "${side}"})
b = Label(two, "Rear engine", {side: "${side}"})`

const mast = (side: string) => farApart(side, (along) => `[0, ${along}, 0]`, '[0.6, 6, 0.6]')
const train = (side: string) => farApart(side, (along) => `[${along}, 0, 0]`, '[6, 0.8, 0.8]')

describe.each([
  { shape: 'a tall part', program: mast, side: 'left', size: { width: 690, height: 140 } },
  { shape: 'a tall part', program: mast, side: 'right', size: { width: 690, height: 140 } },
  { shape: 'a long part', program: train, side: 'above', size: { width: 320, height: 240 } },
  { shape: 'a long part', program: train, side: 'below', size: { width: 320, height: 240 } },
])('3D scene: two labels on side $side, one at each end of $shape', ({ program, side, size }) => {
  it('are inside the picture at the start, and in each frame of a slider jump', async () => {
    await draw(size, program(side))
    expect(tags()).toHaveLength(2)
    expect(cutOff()).toEqual([])
    for (const end of ['max', 'min'] as const) {
      const cut = new Set<string>()
      await slideTo(end, () => { for (const text of cutOff()) cut.add(text) })
      expect([...cut]).toEqual([])
      expect(covered()).toEqual([])
    }
  })
})

describe.each([{ width: 690, height: 480 }, { width: 420, height: 213 }])('3D scene: labels in a picture of $width by $height', (size) => {
  it('are inside it at the start, and with the slider at each end', async () => {
    await draw(size, tower)
    expect(tags()).toHaveLength(4)
    expect(cutOff()).toEqual([])
    for (const end of ['max', 'min'] as const) {
      await slideTo(end)
      expect(cutOff()).toEqual([])
      expect(covered()).toEqual([])
    }
  })

  it.each(['top', 'bottom'])('are inside it when many of them are at the %s of one side', async (end) => {
    await draw(size, row(end))
    expect(tags()).toHaveLength(6)
    expect(cutOff()).toEqual([])
    expect(covered()).toEqual([])
  })
})
