import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { BarChartImpl, LineChartImpl } from '../../shell/src/charts-impl.tsx'
import { Alert, AlertDescription, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { Avatar } from '@berberine/shell/ui/avatar.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Heatmap } from '@berberine/shell/ui/heatmap.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu']
const WEEKS = [[4, 7, 3, 9], [8, 2, 6, 5]]

function LiveData() {
  const [calls, setCalls] = useState(['Asha called', 'Ben called'])
  const [warned, warn] = useState(false)
  const [week, setWeek] = useState(0)
  const chart = { labels: DAYS, series: [{ category: 'Steps', values: WEEKS[week] ?? [] }] }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => { setCalls((old) => [`Call ${String(old.length + 1)}`, ...old]) }}>Add a row</Button>
        <Button size="sm" variant="outline" onClick={() => { warn((old) => !old) }}>Warn me</Button>
        <Button size="sm" variant="outline" onClick={() => { setWeek((old) => 1 - old) }}>Next week</Button>
      </div>
      {warned && <Alert variant="warning"><AlertTitle>The line is busy</AlertTitle><AlertDescription>Two people wait.</AlertDescription></Alert>}
      <List label="Calls">{calls.map((call) => <ListRow key={call} title={call} />)}</List>
      <BarChartImpl props={chart} />
      <LineChartImpl props={chart} />
    </div>
  )
}

export default { title: 'Skins/Rows, Alerts, and charts', component: LiveData } satisfies Meta<typeof LiveData>
type Story = StoryObj<typeof LiveData>

const frame = () => new Promise((done) => { requestAnimationFrame(done) })
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms) })

async function pathOf(read: () => number, act: () => Promise<void>): Promise<number[]> {
  const path = [read()]
  await act()
  for (const end = performance.now() + 900; performance.now() < end; await frame()) path.push(read())
  return path
}

function arrivesHere(): boolean {
  const probe = document.body.appendChild(document.createElement('i'))
  probe.className = 'brne-arrive'
  const { animationName } = getComputedStyle(probe)
  probe.remove()
  return animationName === 'brne-arrive'
}

export const Arrivals: Story = { play: async ({ canvas }) => {
  const [first] = await canvas.findAllByRole('listitem')
  if (first === undefined) throw new Error('no row')
  const moves = arrivesHere()
  await expect(getComputedStyle(first).opacity).toBe('1')
  await wait(700)
  for (const [button, find] of [['Add a row', () => canvas.queryByText('Call 3')?.closest('li')], ['Warn me', () => canvas.queryByRole('alert')]] as const) {
    const path = await pathOf(() => { const found = find(); return found ? Number(getComputedStyle(found).opacity) : 1 }, () => userEvent.click(canvas.getByRole('button', { name: button })))
    await expect(Math.min(...path) < 0.9).toBe(moves)
    await expect(path.at(-1)).toBe(1)
  }
  await expect(getComputedStyle(first).opacity).toBe('1')
} }

export const Values: Story = {
  beforeEach: () => {
    document.body.style.setProperty('--brne-chart-time', '400ms')
    document.body.style.setProperty('--brne-chart-curve', 'cubic-bezier(0.2, 0, 0, 1)')
    return () => { document.body.style.removeProperty('--brne-chart-time'); document.body.style.removeProperty('--brne-chart-curve') }
  },
  play: async ({ canvas, canvasElement }) => {
    const height = () => canvasElement.querySelector('.recharts-bar-rectangle')?.getBoundingClientRect().height ?? 0
    await waitFor(() => expect(height()).toBeGreaterThan(20), { timeout: 5_000 })
    await wait(600)
    const path = await pathOf(height, () => userEvent.click(canvas.getByRole('button', { name: 'Next week' })))
    const [from = 0, to = 0] = [path[0], path.at(-1)]
    await expect(to).toBeGreaterThan(from + 20)
    const between = path.filter((one) => one > from + 1 && one < to - 1)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) await expect(between).toEqual([])
    else await expect(between.length).toBeGreaterThan(5)
    await expect(Math.max(...path)).toBeLessThanOrEqual(to + 0.5)
  },
}

const PEOPLE = ['Wanda Moss', 'Asha Iyer'] as const
const sizeOf = (element: Element | null | undefined) => Number.parseFloat(getComputedStyle(element ?? document.body).fontSize)

export const Words: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <span className="brne-text-axis">Words of a chart</span>
      <span className="brne-text-initials">WM</span>
      <div className="flex items-center gap-2">{(['sm', 'md', 'lg'] as const).flatMap((size) => PEOPLE.map((name) => <Avatar key={`${size} ${name}`} name={name} size={size} />))}</div>
      <Heatmap label="Calls by day and hour" rows={DAYS} columns={['9', '12', '15', '18']} values={DAYS.map((_day, row) => WEEKS.flat().slice(row, row + 4))} unit="calls" />
      <BarChartImpl props={{ labels: DAYS, series: [{ category: 'Steps', values: [1200, 5400, 3300, 9800] }] }} />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('.recharts-text').length).toBeGreaterThan(4), { timeout: 5_000 })
    const [axis, initials] = [sizeOf(canvas.getByText('Words of a chart')), sizeOf(canvasElement.querySelector('.brne-text-initials'))]
    const texts = [...canvasElement.querySelectorAll('.recharts-text')]
    await expect([...new Set(texts.map(sizeOf))]).toEqual([axis])
    const chart = canvasElement.querySelector('.recharts-surface')?.getBoundingClientRect()
    await expect(texts.filter((text) => text.getBoundingClientRect().left < (chart?.left ?? 0))).toEqual([])
    const avatars = [...canvasElement.querySelectorAll('[data-brne=avatar]')]
    const letters = avatars.map((avatar) => avatar.firstElementChild)
    await expect(letters.map((one) => sizeOf(one) / initials).map((share) => share.toFixed(2))).toEqual(['0.83', '0.83', '1.00', '1.00', '1.33', '1.33'])
    await expect(avatars.filter((avatar, at) => (letters[at]?.getBoundingClientRect().width ?? 0) > avatar.clientWidth)).toEqual([])
  },
}
