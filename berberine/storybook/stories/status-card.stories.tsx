import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ClampedText } from '@berberine/shell/ui/clamped-text.tsx'
import { Check, MessageSquare, Trash2 } from '@berberine/shell/ui/icons.tsx'
import { StatusCard } from '@berberine/shell/ui/status-card.tsx'
import { StatusDot } from '@berberine/shell/ui/status-dot.tsx'
import { TimeText } from '@berberine/shell/ui/time-text.tsx'

const done = fn()
/** An old moment, so the text of the time does not change from day to day. */
const TIME = '2025-11-04T14:02:00Z'
const BODY = 'Re-verify the five fixes on the MCP PR. Run the replays, and post what still fails. The head commit is 3bb58e860c, and the changed files are kit-metrics.ts, kit-tools.ts, and their tests.'

const top = (kind: string, state: string, tone: 'info' | 'warning' | 'success' | 'default') => (
  <><Badge variant="outline">{kind}</Badge><StatusDot label={state} showLabel tone={tone} /><span className="ms-auto">#57 · <TimeText value={TIME} /></span></>
)
const actions = (
  <>
    <Button size="xs" variant="ghost"><MessageSquare />2</Button>
    <Button size="xs" variant="outline" className="ms-auto" onClick={done}><Check />Done</Button>
    <Button size="icon-xs" variant="ghost" aria-label="Remove"><Trash2 /></Button>
  </>
)

export default {
  title: 'Records/StatusCard',
  component: StatusCard,
  beforeEach: () => { done.mockClear() },
  args: { tone: 'warning', top: top('handoff', 'claimed', 'warning'), title: 'Verify the fixes of the MCP unit', children: <ClampedText lines={3} text={BODY} />, actions },
} satisfies Meta<typeof StatusCard>
type Story = StoryObj<typeof StatusCard>

const edgeOf = (card: Element) => card.querySelector<HTMLElement>('[data-brne=status-card-edge]')!

export const Default: Story = { play: async ({ canvas }) => {
  const card = canvas.getByRole('article', { name: 'Verify the fixes of the MCP unit' })
  const edge = edgeOf(card)
  // The edge is a straight bar that fills the height inside the border, not a thick left border that curves.
  await expect(getComputedStyle(card).borderLeftWidth).toBe('1px')
  await expect(edge.offsetWidth).toBe(3)
  await expect(edge.offsetHeight).toBe(card.clientHeight)
  // Only the frame of the edge clips, so a focus mark at the side of the card stays whole.
  await expect(getComputedStyle(card).overflow).toBe('visible')
  await expect(getComputedStyle(edge.parentElement!).overflow).toBe('hidden')
  // The warning edge has the colour of a warning StatusDot.
  await expect(getComputedStyle(edge).backgroundColor).toBe(getComputedStyle(card.querySelector('[data-brne=status-dot-mark]')!).backgroundColor)
  await expect(edge.parentElement).toHaveAttribute('aria-hidden', 'true')
  await userEvent.click(canvas.getByRole('button', { name: 'Done' }))
  await expect(done).toHaveBeenCalledTimes(1)
} }

/** A feed of a board, as an agent builds it: one card for each post, the tone from its state. */
export const Feed: Story = { render: () => (
  <div className="flex flex-col gap-2">
    <StatusCard tone="warning" top={top('handoff', 'claimed', 'warning')} title="Verify the fixes of the MCP unit" actions={actions}>
      <ClampedText lines={3} text={BODY} />
      <span className="text-xs text-muted-foreground">Claimed by Codex</span>
    </StatusCard>
    <StatusCard tone="info" top={top('review', 'open', 'info')} title="Review the kit matching settings" actions={actions}>
      <ClampedText lines={3} text="Two switches in the Settings tab. Check that the first write sets both keys." />
    </StatusCard>
    <StatusCard tone="success" top={top('handoff', 'done', 'success')} title="Merge the widget kit stack">
      <span className="text-xs text-muted-foreground">Outcome: all eight merged.</span>
    </StatusCard>
  </div>
), play: async ({ canvas }) => {
  const cards = canvas.getAllByRole('article')
  await expect(cards.map((card) => card.getAttribute('data-tone'))).toEqual(['warning', 'info', 'success'])
  const colours = cards.map((card) => getComputedStyle(edgeOf(card)).backgroundColor)
  await expect(new Set(colours).size).toBe(3)
} }

export const Tones: Story = { render: () => (
  <div className="flex flex-col gap-2">
    {(['default', 'info', 'success', 'warning', 'destructive'] as const).map((tone) => <StatusCard key={tone} tone={tone} title={tone} />)}
  </div>
), play: async ({ canvas }) => {
  const colours = canvas.getAllByRole('article').map((card) => getComputedStyle(edgeOf(card)).backgroundColor)
  await expect(new Set(colours).size).toBe(5)
} }

export const Muted: Story = { args: { tone: 'default', muted: true, top: top('note', 'archived', 'default'), actions: undefined }, play: async ({ canvas }) => {
  const card = canvas.getByRole('article')
  const quiet = getComputedStyle(card.querySelector('[data-brne=status-card-top]')!).color
  await expect(getComputedStyle(card.querySelector('[data-brne=status-card-title]')!).color).toBe(quiet)
  await expect(getComputedStyle(card.querySelector('[data-brne=status-card-body]')!).color).toBe(quiet)
} }

export const OnlyATitle: Story = { args: { top: undefined, children: undefined, actions: false, tone: 'info' }, play: async ({ canvas }) => {
  const card = canvas.getByRole('article', { name: 'Verify the fixes of the MCP unit' })
  await expect(card.querySelector('[data-brne=status-card-top], [data-brne=status-card-body], [data-brne=status-card-actions]')).toBeNull()
} }

export const NoTitle: Story = { args: { title: undefined, 'aria-label': 'Handoff 57' }, play: async ({ canvas }) => {
  await expect(canvas.getByRole('article', { name: 'Handoff 57' })).toBeVisible()
} }

export const LongTexts: Story = { args: { title: 'averyveryverylongtitlethatdoesnotbreakandgoesonandonuntilitistoolongforthewindow', children: 'See /Users/ada/Documents/a-very-long-folder-name/and-another-one/notes-of-the-meeting.md' } }
