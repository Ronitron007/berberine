import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { StatusDot } from '@berberine/shell/ui/status-dot.tsx'

export default { title: 'Facts/StatusDot', component: StatusDot, args: { label: 'Running', tone: 'success' } } satisfies Meta<typeof StatusDot>
type Story = StoryObj<typeof StatusDot>

const mark = () => document.querySelector<HTMLElement>('[data-brne=status-dot-mark]')!

/** Only the dot shows. A screen reader hears the word, and the pointer finds it. */
export const Default: Story = { play: async ({ canvas }) => {
  await expect(mark().getBoundingClientRect().width).toBe(8)
  const word = canvas.getByText('Running')
  await expect(word.getBoundingClientRect().width).toBeLessThanOrEqual(1)
  await expect(word.closest('[aria-hidden]')).toBeNull()
  await expect(canvas.getByTitle('Running')).toContainElement(mark())
} }
export const Tones: Story = { render: () => (
  <div className="flex flex-col items-start gap-2">
    <StatusDot showLabel label="Idle" />
    <StatusDot showLabel label="Draft" tone="info" />
    <StatusDot showLabel label="Merged" tone="success" />
    <StatusDot showLabel label="Waits for you" tone="warning" />
    <StatusDot showLabel label="Failed" tone="destructive" />
  </div>
), play: async ({ canvas }) => {
  await expect(canvas.getByText('Idle').getBoundingClientRect().width).toBeGreaterThan(10)
  const looks = [...document.querySelectorAll('[data-brne=status-dot-mark]')].map((dot) => getComputedStyle(dot).backgroundColor)
  await expect(new Set(looks).size).toBe(5)
} }
/** The pulse is gone with "Reduce motion", and the dot and its word stay. */
export const Pulse: Story = { args: { pulse: true, showLabel: true }, play: async ({ canvas }) => {
  const pulse = getComputedStyle(document.querySelector('[data-brne=status-dot-pulse]')!)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  await expect([pulse.display === 'none', pulse.animationName]).toEqual(still ? [true, 'ping'] : [false, 'ping'])
  await expect(mark()).toBeVisible()
  await expect(canvas.getByText('Running')).toBeVisible()
} }
export const InAText: Story = { render: (args) => <p className="m-0 text-sm">The build <StatusDot {...args} className="mx-0.5" /> runs on the Mac.</p> }
export const LongText: Story = { args: { showLabel: true, label: 'Waits for supercalifragilisticexpialidocious-and-more-of-it-in-one-word' } }
