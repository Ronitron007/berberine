import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { StatusLine } from '@berberine/shell/ui/status-line.tsx'
import { Toolbar } from '@berberine/shell/ui/toolbar.tsx'

const lines = (count: number) => Array.from({ length: count }, (_, index) => <p key={index} className="m-0 py-1 text-sm">Line {index + 1}</p>)
const title = <h1 className="m-0 text-sm font-semibold">Meeting notes</h1>

export default { title: 'Layout/Page', component: Page, parameters: { docs: { story: { inline: false, iframeHeight: 300 } } }, args: { top: title, children: lines(30), bottom: <StatusLine text="Saved" /> } } satisfies Meta<typeof Page>
type Story = StoryObj<typeof Page>

const part = (name: string) => document.querySelector<HTMLElement>(`[data-brne=page-${name}]`)!
const box = (name: string) => part(name).getBoundingClientRect()
const line = (text: string) => [...part('middle').querySelectorAll('p')].find((one) => one.textContent === text)!.getBoundingClientRect()
const scrolled = () => ['top', 'bottom'].map((name) => part(name).hasAttribute('data-scrolled'))

export const Default: Story = { play: async () => {
  await expect(box('top').top).toBe(0)
  await expect(box('bottom').bottom).toBe(window.innerHeight)
  await expect(box('middle').width).toBe(window.innerWidth)
  part('middle').scrollTop = 200
  await expect(part('middle').scrollTop).toBe(200)
  window.scrollTo(0, 200)
  await expect(window.scrollY).toBe(0)
  await expect(box('top').top).toBe(0)
  await expect(box('bottom').bottom).toBe(window.innerHeight)
  part('middle').scrollTop = 0
  await expect(line('Line 1').top).toBeGreaterThanOrEqual(box('top').bottom)
  part('middle').scrollTop = 10_000
  await expect(line('Line 30').bottom).toBeLessThanOrEqual(box('bottom').top)
} }
export const ContentBelowTheBars: Story = { play: async () => {
  await waitFor(() => expect(scrolled()).toEqual([false, true]))
  part('middle').scrollTop = 200
  await waitFor(() => expect(scrolled()).toEqual([true, true]))
  part('middle').scrollTop = 10_000
  await waitFor(() => expect(scrolled()).toEqual([true, false]))
  part('middle').scrollTop = 0
  await waitFor(() => expect(scrolled()).toEqual([false, true]))
} }
export const NothingToScroll: Story = { args: { children: lines(2) }, play: async () => { await expect(scrolled()).toEqual([false, false]) } }
export const GrowsInside: Story = { args: { children: <div className="h-full" data-testid="full">{lines(2)}</div> }, play: async ({ canvas }) => {
  await expect(scrolled()).toEqual([false, false])
  const more = document.createElement('div')
  more.style.height = '900px'
  canvas.getByTestId('full').append(more)
  await waitFor(() => expect(scrolled()).toEqual([false, true]))
  more.remove()
  await waitFor(() => expect(scrolled()).toEqual([false, false]))
} }
export const OverlayOfAnAuthor: Story = { args: { children: <div className="fixed inset-0 z-10 grid place-items-center bg-background text-sm" data-testid="cover">Drop a file here</div> }, play: async ({ canvas }) => {
  if (getComputedStyle(document.body).getPropertyValue('--brne-bar-under') === '1') return
  const cover = canvas.getByTestId('cover')
  await expect(document.elementFromPoint(20, box('top').top + 4)).toBe(cover)
  await expect(document.elementFromPoint(20, box('bottom').bottom - 4)).toBe(cover)
} }
export const Keyboard: Story = { args: { top: <Toolbar label="Notes"><Button size="sm" variant="ghost">New note</Button><Button size="sm" variant="ghost">Share</Button></Toolbar>, children: <div className="flex flex-col items-start gap-2">{Array.from({ length: 30 }, (_, index) => <Button key={index} variant="outline">Note {index + 1}</Button>)}</div> }, play: async () => {
  const room = getComputedStyle(part('middle')).marginTop === '0px' ? 0 : 5
  let seen = 0
  for (const back of [false, true]) {
    for (let press = 0; press < 32; press += 1) {
      await userEvent.tab({ shift: back })
      const at = document.activeElement
      if (at === null || !part('middle').contains(at) || at === part('middle')) continue
      const { top, bottom } = at.getBoundingClientRect()
      await expect(top - room).toBeGreaterThanOrEqual(box('top').bottom)
      await expect(bottom + room).toBeLessThanOrEqual(box('bottom').top)
      seen += 1
    }
  }
  await expect(seen).toBeGreaterThan(50)
} }
export const OnlyTheMiddle: Story = { args: { top: undefined, bottom: undefined, children: lines(3) }, play: async () => {
  await expect(box('middle').height).toBe(window.innerHeight)
  await expect(document.querySelector('header, footer')).toBeNull()
} }
export const Flush: Story = { args: { flush: true, children: <div className="h-full bg-muted p-3 text-sm" data-testid="canvas">A canvas</div> }, play: async ({ canvas }) => {
  const child = canvas.getByTestId('canvas').getBoundingClientRect()
  await expect([child.left, child.top, child.width, child.height]).toEqual([0, box('top').bottom, window.innerWidth, box('bottom').top - box('top').bottom])
} }
export const WithNothing: Story = { args: { top: false, bottom: false, children: <Empty className="h-full" title="No notes yet" icon={false} action={<Button size="sm">New note</Button>} /> }, play: async () => {
  await expect(document.querySelector('[data-brne=page]')?.children).toHaveLength(1)
  await expect(document.querySelector('[data-brne=empty]')?.children).toHaveLength(2)
} }
export const TooLittleRoom: Story = { args: { top: lines(8), bottom: lines(8) }, play: async () => {
  await expect(box('middle').height).toBeGreaterThanOrEqual(64)
  await expect(box('bottom').bottom).toBe(window.innerHeight)
  part('bottom').scrollTop = 1000
  await expect(part('bottom').scrollTop).toBeGreaterThan(0)
} }
