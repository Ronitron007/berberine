import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ClampedText } from '@berberine/shell/ui/clamped-text.tsx'
import { Check, MessageSquare, Trash2 } from '@berberine/shell/ui/icons.tsx'
import { StatusCard } from '@berberine/shell/ui/status-card.tsx'
import { TimeText } from '@berberine/shell/ui/time-text.tsx'

const done = fn()
/** An old moment, so the text of the time does not change from day to day. */
const TIME = '2025-11-04T14:02:00Z'
const BODY = 'Re-verify the five fixes on the MCP PR. Run the replays, and post what still fails. The head commit is 3bb58e860c, and the changed files are kit-metrics.ts, kit-tools.ts, and their tests.'

const top = (kind: string, id: number) => (
  <><span className="font-semibold">{kind}</span><span className="ms-auto">#{id} · <TimeText value={TIME} /></span></>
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
  args: { status: { label: 'Claimed', tone: 'warning' }, top: top('handoff', 57), title: 'Verify the fixes of the MCP unit', children: <ClampedText lines={3} text={BODY} />, actions },
} satisfies Meta<typeof StatusCard>
type Story = StoryObj<typeof StatusCard>

const pillOf = (card: Element) => card.querySelector<HTMLElement>('[data-brne=status-card-status]')!

export const Default: Story = { play: async ({ canvas }) => {
  const card = canvas.getByRole('article', { name: 'Verify the fixes of the MCP unit' })
  // The state is a word, first in the top row, in the colours of the Badge of its tone.
  const pill = pillOf(card)
  await expect(pill).toHaveTextContent('Claimed')
  await expect(pill.parentElement!.firstElementChild).toBe(pill)
  await expect(pill).toHaveAttribute('data-variant', 'warning')
  // A screen reader hears the state with the card, also when it comes to the card by its heading.
  await expect(card).toHaveAccessibleDescription('Claimed')
  // The title is a heading, so a screen reader goes from card to card.
  const heading = canvas.getByRole('heading', { level: 3, name: 'Verify the fixes of the MCP unit' })
  await expect(heading).toBeVisible()
  // The text keeps 10 points from the border.
  await expect(heading.getBoundingClientRect().left - card.getBoundingClientRect().left).toBeGreaterThanOrEqual(10)
  // No colour edge: the left border is the same as the other ones.
  await expect(getComputedStyle(card).borderLeftWidth).toBe(getComputedStyle(card).borderRightWidth)
  await expect(getComputedStyle(card).borderLeftColor).toBe(getComputedStyle(card).borderRightColor)
  await userEvent.click(canvas.getByRole('button', { name: 'Done' }))
  await expect(done).toHaveBeenCalledTimes(1)
} }

/** A feed of a board, as an agent builds it: one card for each post. */
export const Feed: Story = { render: () => (
  <div className="flex flex-col gap-2">
    <StatusCard status={{ label: 'Claimed', tone: 'warning' }} top={top('handoff', 57)} title="Verify the fixes of the MCP unit" actions={actions}>
      <ClampedText lines={3} text={BODY} />
      <span className="text-xs text-muted-foreground">Claimed by Codex</span>
    </StatusCard>
    <StatusCard status={{ label: 'Open', tone: 'info' }} top={top('review', 56)} title="Review the kit matching settings" actions={actions}>
      <ClampedText lines={3} text="Two switches in the Settings tab. Check that the first write sets both keys." />
    </StatusCard>
    <StatusCard status={{ label: 'Done', tone: 'success' }} top={top('handoff', 55)} title="Merge the widget kit stack">
      <span className="text-xs text-muted-foreground">Outcome: all eight merged.</span>
    </StatusCard>
  </div>
), play: async ({ canvas }) => {
  await expect(canvas.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Verify the fixes of the MCP unit', 'Review the kit matching settings', 'Merge the widget kit stack'])
  await expect(canvas.getAllByRole('article').map((card) => pillOf(card).textContent)).toEqual(['Claimed', 'Open', 'Done'])
} }

export const Tones: Story = { render: () => (
  <div className="flex flex-col gap-2">
    {(['default', 'info', 'success', 'warning', 'destructive'] as const).map((tone) => <StatusCard key={tone} status={{ label: tone, tone }} title={`A ${tone} item`} />)}
  </div>
), play: async ({ canvas }) => {
  const looks = canvas.getAllByRole('article').map((card) => { const style = getComputedStyle(pillOf(card)); return `${style.backgroundColor} ${style.color}` })
  await expect(new Set(looks).size).toBe(5)
  await expect(canvas.getAllByRole('article').map((card) => card.getAttribute('data-tone'))).toEqual(['default', 'info', 'success', 'warning', 'destructive'])
} }

export const Muted: Story = { args: { status: { label: 'Failed', tone: 'destructive' }, muted: true, top: top('note', 12), actions: undefined }, play: async ({ canvas }) => {
  const card = canvas.getByRole('article')
  const quiet = getComputedStyle(card.querySelector('[data-brne=status-card-top]')!).color
  await expect(getComputedStyle(card.querySelector('[data-brne=status-card-title]')!).color).toBe(quiet)
  await expect(getComputedStyle(card.querySelector('[data-brne=status-card-body]')!).color).toBe(quiet)
  // A muted card keeps the word of its state, but not the colour.
  await expect(pillOf(card)).toHaveAttribute('data-variant', 'outline')
} }

export const OnlyATitle: Story = { args: { status: undefined, top: undefined, children: undefined, actions: false, level: 2 }, play: async ({ canvas }) => {
  const card = canvas.getByRole('article', { name: 'Verify the fixes of the MCP unit' })
  await expect(canvas.getByRole('heading', { level: 2 })).toBeVisible()
  await expect(card.querySelector('[data-brne=status-card-top], [data-brne=status-card-body], [data-brne=status-card-actions]')).toBeNull()
} }

export const OnlyAStatus: Story = { args: { top: undefined, children: undefined, actions: undefined }, play: async ({ canvas }) => {
  await expect(pillOf(canvas.getByRole('article'))).toHaveTextContent('Claimed')
} }

export const NoTitle: Story = { args: { title: undefined, 'aria-label': 'Handoff 57' }, play: async ({ canvas }) => {
  await expect(canvas.getByRole('article', { name: 'Handoff 57' })).toBeVisible()
  await expect(canvas.queryByRole('heading')).toBeNull()
} }

export const LongTexts: Story = { args: { status: { label: 'Waiting for the review of a second model', tone: 'info' }, title: 'averyveryverylongtitlethatdoesnotbreakandgoesonandonuntilitistoolongforthewindow', children: 'See /Users/ada/Documents/a-very-long-folder-name/and-another-one/notes-of-the-meeting.md' }, play: async ({ canvas }) => {
  const card = canvas.getByRole('article')
  await expect(pillOf(card).offsetWidth).toBeLessThanOrEqual(card.clientWidth)
} }
