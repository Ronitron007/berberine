import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { StatusLine } from '@berberine/shell/ui/status-line.tsx'

const lines = (count: number) => Array.from({ length: count }, (_, index) => <p key={index} className="m-0 py-1 text-sm">Line {index + 1}</p>)
const title = <h1 className="m-0 text-sm font-semibold">Meeting notes</h1>

// A Page fills its window, so the docs give each story a window of its own.
export default { title: 'Layout/Page', component: Page, parameters: { docs: { story: { inline: false, iframeHeight: 300 } } }, args: { top: title, children: lines(30), bottom: <StatusLine text="Saved" /> } } satisfies Meta<typeof Page>
type Story = StoryObj<typeof Page>

const part = (name: string) => document.querySelector<HTMLElement>(`[data-brne=page-${name}]`)!
const box = (name: string) => part(name).getBoundingClientRect()

export const Default: Story = { play: async () => {
  await expect(box('top').top).toBe(0)
  await expect(box('bottom').bottom).toBe(window.innerHeight)
  await expect(box('middle').width).toBe(window.innerWidth)
  // Only the middle scrolls: the top and the bottom stay.
  part('middle').scrollTop = 200
  await expect(part('middle').scrollTop).toBe(200)
  window.scrollTo(0, 200)
  await expect(window.scrollY).toBe(0)
  await expect(box('top').top).toBe(0)
  await expect(box('bottom').bottom).toBe(window.innerHeight)
  await expect(box('middle').top).toBe(box('top').bottom)
} }
export const OnlyTheMiddle: Story = { args: { top: undefined, bottom: undefined, children: lines(3) }, play: async () => {
  await expect(box('middle').height).toBe(window.innerHeight)
  await expect(document.querySelector('header, footer')).toBeNull()
} }
/** The child fills the window up to its sides. */
export const Flush: Story = { args: { flush: true, children: <div className="h-full bg-muted p-3 text-sm" data-testid="canvas">A canvas</div> }, play: async ({ canvas }) => {
  const child = canvas.getByTestId('canvas').getBoundingClientRect()
  await expect([child.left, child.top, child.width, child.height]).toEqual([0, box('middle').top, window.innerWidth, box('middle').height])
} }
export const WithNothing: Story = { args: { top: false, bottom: false, children: <Empty className="h-full" title="No notes yet" icon={false} action={<Button size="sm">New note</Button>} /> }, play: async () => {
  await expect(document.querySelector('[data-brne=page]')?.children).toHaveLength(1)
  await expect(document.querySelector('[data-brne=empty]')?.children).toHaveLength(2)
} }
/** In a window with too little room, the top and the bottom scroll, and the middle keeps a few lines. */
export const TooLittleRoom: Story = { args: { top: lines(8), bottom: lines(8) }, play: async () => {
  await expect(box('middle').height).toBeGreaterThanOrEqual(64)
  await expect(box('bottom').bottom).toBe(window.innerHeight)
  part('bottom').scrollTop = 1000
  await expect(part('bottom').scrollTop).toBeGreaterThan(0)
} }
