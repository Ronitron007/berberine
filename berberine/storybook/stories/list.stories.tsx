import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { Avatar } from '@berberine/shell/ui/avatar.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button, buttonVariants } from '@berberine/shell/ui/button.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { Archive, FileText } from '@berberine/shell/ui/icons.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'
import { StatusDot } from '@berberine/shell/ui/status-dot.tsx'
import { TimeText } from '@berberine/shell/ui/time-text.tsx'
import { lineOf } from './line-of.ts'

const press = fn()
const archive = fn()

export default { title: 'Records/List', component: List, subcomponents: { ListRow }, beforeEach: () => { press.mockClear(); archive.mockClear() }, args: { label: 'Notes' } } satisfies Meta<typeof List>
type Story = StoryObj<typeof List>

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-brne=list-row]')]
const icon = (name: string) => <Button size="icon-xs" variant="ghost" aria-label={`Archive ${name}`} onClick={() => { archive(name) }}><Archive /></Button>

export const Default: Story = { args: { children: <>
  <ListRow leading={<FileText />} title="Meeting on Friday" note="Three open points" trailing="14:02" />
  <ListRow leading={<FileText />} title="Ideas" trailing={<Badge variant="secondary">4</Badge>} />
  <ListRow title="No mark" note="A row needs only its title" />
</> }, play: async ({ canvas }) => {
  await expect(within(canvas.getByRole('list', { name: 'Notes' })).getAllByRole('listitem')).toHaveLength(3)
  const line = getComputedStyle(document.body).getPropertyValue('--brne-divider-thick') || '1px'
  await expect(rows().map((row) => getComputedStyle(row).borderBottomWidth)).toEqual([line, line, '0px'])
  await expect(canvas.queryByRole('button')).toBeNull()
} }

const TICKETS = [
  { id: 'a', title: 'The panel closes too early', note: 'Ada', state: 'Running', tone: 'success' },
  { id: 'b', title: 'Tabs go back after a drag', note: 'Opus', state: 'Failed', tone: 'destructive' },
  { id: 'c', title: 'A new icon for the menu bar', note: 'Grace', state: 'Waits', tone: 'default' },
] as const

function Tickets({ refuses = false }: { refuses?: boolean }) {
  const [open, setOpen] = useState<string>('b')
  return (
    <List label="Tickets">
      {TICKETS.map(({ id, title, note, state, tone }) => (
        <ListRow
          key={id}
          leading={<StatusDot label={state} tone={tone} />}
          title={title}
          note={note}
          trailing={id === 'c' ? '3 min ago' : icon(title)}
          selected={id === open}
          onPress={() => { press(id); if (!refuses) setOpen(id) }}
        />
      ))}
    </List>
  )
}
const selected = () => [...document.querySelectorAll('[aria-current=true]')].map((button) => button.querySelector('[title]')?.textContent)

export const Pressed: Story = { render: () => <Tickets />, play: async ({ canvas }) => {
  await expect(selected()).toEqual(['Tabs go back after a drag'])
  await userEvent.click(canvas.getByText('The panel closes too early'))
  await expect(press).toHaveBeenLastCalledWith('a')
  await expect(selected()).toEqual(['The panel closes too early'])
  await expect(rows().map((row) => getComputedStyle(row, '::after').width)).toEqual(['4px', 'auto', 'auto'])
  for (const row of rows()) {
    const { left, right, top, bottom } = row.getBoundingClientRect()
    const { borderTopLeftRadius, borderBottomLeftRadius } = getComputedStyle(row)
    const [above, below] = [borderTopLeftRadius, borderBottomLeftRadius].map((corner) => 4 + Number.parseFloat(corner) * 0.3) as [number, number]
    for (const [x, y] of [[left + above, top + above], [right - above, top + above], [left + below, bottom - below - 1], [right - below, bottom - below - 1]] as const) {
      await expect(document.elementFromPoint(x, y)?.closest('[data-brne=list-row-button], [data-brne=list-row-leading], [data-brne=list-row-trailing]')).toBeTruthy()
    }
  }
  press.mockClear()
  await userEvent.click(canvas.getByText('3 min ago'))
  await expect(press).toHaveBeenCalledExactlyOnceWith('c')
} }
export const AControlWorksAlone: Story = { render: () => <Tickets />, play: async ({ canvas }) => {
  await expect(document.querySelector('button button, button a, a button')).toBeNull()
  await userEvent.click(canvas.getByRole('button', { name: 'Archive The panel closes too early' }))
  await expect(archive).toHaveBeenCalledExactlyOnceWith('The panel closes too early')
  await expect(press).not.toHaveBeenCalled()
  await userEvent.click(document.body)
  await userEvent.tab()
  await expect(canvas.getByRole('button', { name: /^The panel closes too early/ })).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  await expect(press).toHaveBeenCalledExactlyOnceWith('a')
  await userEvent.tab()
  await userEvent.keyboard('{Enter}')
  await expect(archive).toHaveBeenCalledTimes(2)
  await expect(press).toHaveBeenCalledTimes(1)
} }
export const People: Story = { args: { label: 'People', children: ['Ada Lovelace', 'Grace Hopper'].map((name) => (
  <ListRow key={name} leading={<Avatar name={name} silent />} title={name} note={<>Wrote <TimeText value="2025-11-04T14:02:00Z" /></>} trailing={<TimeText value="2025-11-03T09:00:00Z" />} onPress={() => { press(name) }} />
)) }, play: async () => {
  const row = rows()[1]!
  await userEvent.click(row.querySelector('[data-brne=avatar]')!)
  await expect(press).toHaveBeenCalledExactlyOnceWith('Grace Hopper')
  for (const time of row.querySelectorAll('time')) {
    const { left, top, width, height } = time.getBoundingClientRect()
    await expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(time)
    await userEvent.click(time)
  }
  await expect(press).toHaveBeenCalledTimes(3)
} }
export const Refused: Story = { render: () => <Tickets refuses />, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByText('The panel closes too early'))
  await expect(press).toHaveBeenCalledWith('a')
  await expect(selected()).toEqual(['Tabs go back after a drag'])
} }
export const WithAPopup: Story = { parameters: { tall: true }, render: () => (
  <List label="Tickets">
    <ListRow
      title="The panel closes too early"
      onPress={press}
      trailing={<Popover label="More" trigger="More" triggerClassName={buttonVariants({ variant: 'outline', size: 'xs' })}><p className="m-0 text-sm">Opened by Ada</p></Popover>}
    />
  </List>
), play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'More' }))
  await userEvent.click(await canvas.findByText('Opened by Ada'))
  await expect(press).not.toHaveBeenCalled()
} }
export const Tasks: Story = {
  render: function Render() {
    const [done, setDone] = useState<readonly string[]>(['a'])
    return (
      <List label="Tasks">
        {TICKETS.map(({ id, title }) => (
          <ListRow key={id} leading={<Checkbox aria-label={title} checked={done.includes(id)} onCheckedChange={(on) => { setDone(on === true ? [...done, id] : done.filter((one) => one !== id)) }} />} title={title} onPress={press} />
        ))}
      </List>
    )
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Tabs go back after a drag' }))
    await expect(canvas.getByRole('checkbox', { name: 'Tabs go back after a drag' })).toBeChecked()
    await expect(press).not.toHaveBeenCalled()
  },
}
const long = 'A title that does not fit in one line of a window of 320 points, with averyveryveryverylongwordinitthatdoesnotbreak'
export const LongTexts: Story = { args: { children: <>
  <ListRow leading={<FileText />} title={long} note={long} trailing="3 min ago" />
  <ListRow wrap leading={<FileText />} title={long} note="With `wrap`, the whole title shows" trailing={icon('it')} onPress={press} />
  <ListRow title="The panel closes" trailing={<><Button size="sm">Approve</Button><Button size="sm" variant="outline">Reject it</Button></>} />
  <ListRow title="The panel closes too early" trailing={<Badge variant="warning">Waits for you and for others</Badge>} />
  <ListRow title="Short" trailing="An end that takes at most half of the row and then goes on in the next line" />
</> }, play: async () => {
  const [cut, wrapped] = rows()
  const [one, more] = [cut!, wrapped!].map((row) => row.querySelector('[class*=brne-text-body]')!)
  await expect(one!.getBoundingClientRect().height).toBeCloseTo(lineOf(one!), 1)
  await expect(more!.getBoundingClientRect().height).toBeGreaterThan(2 * lineOf(more!))
  await expect(cut!.querySelector(`[title="${long}"]`)).not.toBeNull()
  for (const row of rows()) {
    const end = row.querySelector('[data-brne=list-row-trailing]')!
    await expect(end.getBoundingClientRect().width).toBeLessThanOrEqual(row.getBoundingClientRect().width / 2 + 0.5)
    for (const part of end.children) await expect(part.getBoundingClientRect().left).toBeGreaterThanOrEqual(end.getBoundingClientRect().left)
  }
} }
export const EmptySlots: Story = { args: { children: <><ListRow title="Only a title" note={false} leading={null} trailing={undefined} /><ListRow title="" note="" /></> }, play: async () => {
  await expect(document.querySelector('[data-brne=list-row-leading], [data-brne=list-row-trailing]')).toBeNull()
  const least = Number.parseFloat(getComputedStyle(document.body).getPropertyValue('--brne-row-height')) || 40
  for (const row of rows()) await expect(row.offsetHeight).toBeGreaterThanOrEqual(least)
} }
