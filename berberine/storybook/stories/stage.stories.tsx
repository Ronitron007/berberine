import { StrictMode, useEffect, useRef, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Maximize, Minus, Plus } from '@berberine/shell/ui/icons.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'
import { Select } from '@berberine/shell/ui/select.tsx'
import { Stage, type StageSize } from '@berberine/shell/ui/stage.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { Toolbar } from '@berberine/shell/ui/toolbar.tsx'
import { Tooltip } from '@berberine/shell/ui/tooltip.tsx'

const press = fn()
const log = fn()

/** A sun and three planets, with the colours of the skin. */
function planets(context: CanvasRenderingContext2D, { width, height }: StageSize) {
  const disc = (x: number, radius: number) => { context.beginPath(); context.arc(x, height / 2, radius, 0, Math.PI * 2) }
  context.strokeStyle = 'currentColor'
  context.globalAlpha = 0.35
  for (const orbit of [0.18, 0.3, 0.42]) { disc(width / 2, width * orbit); context.stroke() }
  context.globalAlpha = 1
  context.fillStyle = getComputedStyle(context.canvas).getPropertyValue('--primary')
  disc(width / 2, 14)
  context.fill()
  context.fillStyle = 'currentColor'
  for (const orbit of [0.18, 0.3, 0.42]) { disc(width / 2 + width * orbit, 5); context.fill() }
}
const zoom = (
  <Toolbar label="Zoom">
    <Tooltip text="Zoom out"><Button size="icon-sm" variant="outline" onClick={press}><Minus /></Button></Tooltip>
    <Tooltip text="Zoom in"><Button size="icon-sm" variant="outline" onClick={press}><Plus /></Button></Tooltip>
  </Toolbar>
)

export default { title: 'Content/Stage', component: Stage, beforeEach: () => { press.mockClear(); log.mockClear() }, args: { label: 'The solar system', className: 'h-60', draw: planets } } satisfies Meta<typeof Stage>
type Story = StoryObj<typeof Stage>

const stage = () => document.querySelector<HTMLElement>('[data-brne=stage]')!
const layer = () => document.querySelector<HTMLElement>('[data-brne=stage-drawing]')!
const canvasOf = () => layer().querySelector('canvas')!
const drawn = () => waitFor(() => expect(layer().firstElementChild).not.toBeNull())
const size = (element: Element) => { const { width, height } = element.getBoundingClientRect(); return [Math.round(width), Math.round(height)] }
const at = (x: number, y: number) => { const box = stage().getBoundingClientRect(); return document.elementFromPoint(box.left + x, box.top + y)! }

export const Default: Story = { args: { topLeft: <Badge>Today</Badge>, topRight: zoom, bottomLeft: 'Drag to turn' }, render: (args) => <StrictMode><Stage {...args} /></StrictMode>, play: async ({ canvas }) => {
  await drawn()
  await expect(canvas.getByRole('img', { name: 'The solar system' })).toBeVisible()
  await expect(size(canvasOf())).toEqual([288, 240])
} }

/** It fills the middle of a Page. */
export const InAPage: Story = {
  parameters: { docs: { story: { inline: false, iframeHeight: 300 } } },
  args: { topRight: zoom, bottomLeft: 'Drag to turn', className: '' },
  render: (args) => <Page flush top={<h1 className="m-0 text-sm font-semibold">Space</h1>}><Stage {...args} /></Page>,
  play: async () => {
    await drawn()
    const middle = document.querySelector('[data-brne=page-middle]')!
    await expect(size(canvasOf())).toEqual([middle.clientWidth, middle.clientHeight])
    await expect(middle.scrollHeight).toBe(middle.clientHeight)
  },
}

/** One unit of the drawing is one point, and the canvas has each pixel of the screen. It starts in the text colour. A new size draws again. */
export const Sharp: Story = { args: { draw: (context, { width, height }) => {
  context.fillRect(0, 0, 10, 10)
  context.fillStyle = 'currentColor'
  context.fillRect(width - 10, height - 10, 10, 10)
} }, play: async () => {
  await drawn()
  const check = async (width: number, height: number) => {
    const ratio = devicePixelRatio
    await waitFor(() => expect([canvasOf().width, canvasOf().height]).toEqual([width * ratio, height * ratio]))
    const alpha = (x: number, y: number) => canvasOf().getContext('2d')!.getImageData(x * ratio, y * ratio, 1, 1).data[3]
    await expect([alpha(width - 11, height - 11), alpha(width - 9, height - 9), alpha(width - 1, height - 1)]).toEqual([0, 255, 255])
    const colour = (x: number, y: number) => `rgb(${[...canvasOf().getContext('2d')!.getImageData(x * ratio, y * ratio, 1, 1).data.slice(0, 3)].join(', ')})`
    await expect([colour(1, 1), colour(width - 1, height - 1)]).toEqual([getComputedStyle(stage()).color, getComputedStyle(stage()).color])
  }
  await check(288, 240)
  stage().style.width = '200px'
  stage().style.height = '100px'
  await check(200, 100)
} }

/** An animation stops before the next one starts, and when the Stage goes away. */
export const Animation: Story = { render: function Render() {
  const [shown, setShown] = useState(true)
  const [draw] = useState(() => (context: CanvasRenderingContext2D, { width, height }: StageSize) => {
    log('start', width)
    let angle = 0
    let frame = 0
    const step = () => {
      context.clearRect(0, 0, width, height)
      context.fillStyle = 'currentColor'
      context.fillRect(width / 2 + Math.cos(angle) * 60 - 6, height / 2 + Math.sin(angle) * 60 - 6, 12, 12)
      angle += 0.05
      frame = requestAnimationFrame(step)
    }
    step()
    return () => { log('stop', width); cancelAnimationFrame(frame) }
  })
  return <><Button size="sm" className="mb-2" onClick={() => { setShown(false) }}>Close</Button>{shown ? <Stage label="A turning square" draw={draw} className="h-48" /> : null}</>
}, play: async ({ canvas }) => {
  await drawn()
  stage().style.width = '200px'
  await waitFor(() => expect(log).toHaveBeenLastCalledWith('start', 200))
  await userEvent.click(canvas.getByRole('button', { name: 'Close' }))
  await expect(log.mock.calls).toEqual([['start', 288], ['stop', 288], ['start', 200], ['stop', 200]])
} }

/** An svg fills the Stage, and keeps what it has in it for a screen reader. */
export const Svg: Story = { render: () => (
  <Stage label="Steps of a week" className="h-40">
    <svg viewBox="0 0 70 40">{[12, 30, 22, 38, 8, 26, 33].map((height, day) => <rect key={day} x={day * 10 + 1} y={40 - height} width="8" height={height} className="fill-primary stroke-primary-border" strokeWidth="0.5"><title>{`Day ${String(day + 1)}`}</title></rect>)}</svg>
  </Stage>
), play: async ({ canvas }) => {
  await drawn()
  await expect(canvas.getByRole('group', { name: 'Steps of a week' })).toBeVisible()
  await expect(size(layer().querySelector('svg')!)).toEqual([288, 160])
} }

/** A scene of its own gets each size, never a size of 0, and it does not start again for a new size. */
function Scene({ width, height, ratio }: StageSize) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => { log('mount'); return () => { log('end') } }, [])
  useEffect(() => { log(width, height, ratio) }, [width, height, ratio])
  return <canvas ref={canvas} width={Math.round(width * ratio)} height={Math.round(height * ratio)} className="bg-muted" />
}
export const OwnCanvas: Story = { render: function Render() {
  const [height, setHeight] = useState(0)
  return (
    <>
      <div className="mb-2 flex gap-2">{[160, 0, 120].map((next) => <Button key={next} size="sm" onClick={() => { setHeight(next) }}>{next}</Button>)}</div>
      <div style={{ height }}><Stage label="A scene">{(space) => <Scene {...space} />}</Stage></div>
    </>
  )
}, play: async ({ canvas }) => {
  await expect(log).not.toHaveBeenCalled()
  for (const height of ['160', '0', '120']) {
    await userEvent.click(canvas.getByRole('button', { name: height }))
    await new Promise((resolve) => { setTimeout(resolve, 60) })
  }
  await expect(size(canvasOf())).toEqual([288, 120])
  await expect(log.mock.calls).toEqual([['mount'], [288, 160, devicePixelRatio], [288, 120, devicePixelRatio]])
} }

/** The pointer reaches a button. It goes through a hint, and through the space between the slots. */
export const PointerThrough: Story = { args: { topLeft: <Text size="xs" muted>Turn it</Text>, topRight: zoom, bottomLeft: <Badge>Paused</Badge>, bottomRight: <Button size="icon-sm" variant="outline" aria-label="Full size" onClick={press}><Maximize /></Button> }, play: async ({ canvas }) => {
  await drawn()
  for (const [x, y] of [[144, 20], [20, 16], [20, 222], [144, 222], [144, 120]] as const) await expect(at(x, y), `${String(x)} ${String(y)}`).toBe(canvasOf())
  await expect(at(265, 222).closest('button')).toHaveAccessibleName('Full size')
  await userEvent.click(canvas.getByRole('button', { name: 'Full size' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }))
  await expect(press).toHaveBeenCalledTimes(2)
} }

/** The popup of a control in a slot takes the pointer too, and not the drawing under it. */
export const PopupInASlot: Story = { render: function Render(args) {
  const [turn, setTurn] = useState('slow')
  return <Stage {...args} topLeft={<Select label="Turn" options={[{ value: 'slow', label: 'Slow' }, { value: 'fast', label: 'Fast' }]} value={turn} onValueChange={(next) => { log(next); setTurn(next) }} />} topRight={<Popover label="Help">Drag to turn the planets.</Popover>} />
}, play: async ({ canvas }) => {
  await drawn()
  const hits = (element: Element) => { const { left, top, width, height } = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(left + width / 2, top + height / 2)) }
  await userEvent.click(canvas.getByRole('combobox'))
  const fast = await canvas.findByRole('option', { name: 'Fast' })
  await waitFor(() => expect(hits(fast)).toBe(true))
  await userEvent.click(fast)
  await expect(log).toHaveBeenCalledExactlyOnceWith('fast')
  await userEvent.click(canvas.getByRole('button', { name: 'Help' }))
  const help = await canvas.findByText('Drag to turn the planets.')
  await waitFor(() => expect(hits(help)).toBe(true))
} }

/** A long hint wraps beside the tools, and a slot with nothing in it takes no room. */
export const LongSlots: Story = { args: { topLeft: 'A long hint that does not fit beside the tools of the other corner, so it wraps', topRight: zoom, bottomLeft: false, bottomRight: 'Averylongwordwithnospaceinitthatgoesonandonandonandon and more' }, play: async () => {
  await drawn()
  await expect([...stage().children].slice(1).map((row) => row.childElementCount)).toEqual([2, 1])
  const edge = stage().getBoundingClientRect().right
  for (const part of stage().querySelectorAll('*')) {
    await expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(edge)
    if (part.tagName === 'DIV') await expect(part.scrollWidth).toBeLessThanOrEqual(part.clientWidth)
  }
} }

/** In a parent with no height it takes its height from its width. */
export const NoHeight: Story = { args: { className: '' }, render: (args) => <div className="flex flex-col"><Stage {...args} /></div>, play: async () => {
  await drawn()
  await expect(size(stage())).toEqual([288, 162])
} }
