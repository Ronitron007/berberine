import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, spyOn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { TimeText } from '@berberine/shell/ui/time-text.tsx'

const [SECOND, MINUTE, HOUR, DAY] = [1000, 60_000, 3_600_000, 86_400_000]
/** Half past nine in the morning of a Wednesday, on the clock of the machine. */
const NOW = new Date(2026, 11, 16, 9, 30, 0).getTime()
/** The clock of a test. Each test moves it by hand. */
const clock = { now: NOW, hidden: false }
const onEnd = fn()

export default {
  title: 'Facts/TimeText',
  component: TimeText,
  args: { value: NOW - 3 * MINUTE },
  beforeEach: () => {
    Object.assign(clock, { now: NOW, hidden: false })
    onEnd.mockClear()
    // A spy of Storybook reads the clock for its own log, so these two are no spies.
    const { now } = Date
    Date.now = () => clock.now
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => clock.hidden })
    return () => {
      Date.now = now
      Reflect.deleteProperty(document, 'hidden')
    }
  },
} satisfies Meta<typeof TimeText>
type Story = StoryObj<typeof TimeText>

const times = () => [...document.querySelectorAll('[data-brne=time-text]')].map((time) => time.textContent)
const wait = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms) })
const hide = (hidden: boolean) => { clock.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')) }
// The words come from the language of the machine, so a test names the count and the unit.
const ago = (count: number, unit: Intl.RelativeTimeFormatUnit) => new Intl.RelativeTimeFormat(undefined, { style: 'short' }).format(count, unit)
const just = () => new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(0, 'second')
const written = (time: number, options: Intl.DateTimeFormatOptions) => new Date(time).toLocaleString(undefined, options)
const day = { day: 'numeric', month: 'short' } as const
const hour = { hour: 'numeric', minute: '2-digit' } as const

/** A `<time>` with the whole time for a machine and for the pointer, and no tab stop. */
export const Default: Story = { play: async ({ canvas }) => {
  const time = canvas.getByText(ago(-3, 'minute'))
  await expect(time).toHaveAttribute('datetime', new Date(NOW - 3 * MINUTE).toISOString())
  await expect(time.title).toContain('2026')
  await expect(time.title).toContain(written(NOW - 3 * MINUTE, hour).slice(0, 4))
  await expect(time.tabIndex).toBe(-1)
} }

const list = (kind: 'relative' | 'clock' | 'countdown', steps: number[]) => () => <div className="flex flex-col items-start gap-1 text-sm">{steps.map((step) => <TimeText key={step} kind={kind} value={NOW + step} />)}</div>
export const Relative: Story = { render: list('relative', [-10 * SECOND, -MINUTE, -59 * MINUTE, -HOUR, -23 * HOUR, -DAY, -6.9 * DAY, -7 * DAY, -400 * DAY, 20 * SECOND, 5.9 * MINUTE, 2 * HOUR, 3 * DAY, 9 * DAY]), play: async () => {
  await expect(times()).toEqual([
    just(), ago(-1, 'minute'), ago(-59, 'minute'), ago(-1, 'hour'), ago(-23, 'hour'), ago(-1, 'day'), ago(-6, 'day'), written(NOW - 7 * DAY, day), written(NOW - 400 * DAY, { ...day, year: 'numeric' }),
    just(), ago(5, 'minute'), ago(2, 'hour'), ago(3, 'day'), written(NOW + 9 * DAY, day),
  ])
} }
export const Clock: Story = { render: list('clock', [-3 * MINUTE, -10 * HOUR, -400 * DAY]), play: async () => {
  await expect(times()).toEqual([written(NOW - 3 * MINUTE, hour), written(NOW - 10 * HOUR, { ...day, ...hour }), written(NOW - 400 * DAY, { ...day, year: 'numeric', ...hour })])
  // At midnight, the time of this morning gets its day.
  clock.now = new Date(2026, 11, 17).getTime()
  hide(true)
  hide(false)
  await waitFor(() => expect(times()[0]).toBe(written(NOW - 3 * MINUTE, { ...day, ...hour })))
} }
export const Countdown: Story = { render: list('countdown', [9 * SECOND, 4 * MINUTE + 59 * SECOND, HOUR + 2 * MINUTE + 3 * SECOND, DAY - SECOND, 2 * DAY + 3.5 * HOUR, -MINUTE]), play: async () => {
  const unit = (count: number, name: string) => count.toLocaleString(undefined, { style: 'unit', unit: name, unitDisplay: 'narrow' })
  await expect(times()).toEqual(['0:09', '4:59', '1:02:03', '23:59:59', `${unit(2, 'day')} ${unit(3, 'hour')}`, '0:00'])
} }

/** It wakes when the minute is over, and not before. */
export const UpdatesItself: Story = { args: { value: NOW - 4 * MINUTE + 80 }, play: async () => {
  await expect(times()).toEqual([ago(-3, 'minute')])
  await wait(200)
  await expect(times()).toEqual([ago(-3, 'minute')])
  clock.now = NOW + 80
  await waitFor(() => expect(times()).toEqual([ago(-4, 'minute')]))
} }
/** Nothing runs in a hidden page. The text is right at once when the page shows again. */
export const Hidden: Story = { args: { value: NOW - 4 * MINUTE + 80 }, play: async () => {
  hide(true)
  clock.now = NOW + 20 * MINUTE
  await wait(300)
  await expect(times()).toEqual([ago(-3, 'minute')])
  hide(false)
  await waitFor(() => expect(times()).toEqual([ago(-23, 'minute')]))
} }
/** Somebody sets the clock of the machine back while the countdown runs. */
export const ClockSetBack: Story = { args: { kind: 'countdown', value: NOW + 5 * SECOND - 900 }, play: async () => {
  await expect(times()).toEqual(['0:05'])
  clock.now = NOW - MINUTE
  await waitFor(() => expect(times()).toEqual(['1:05']))
} }
/** The laptop goes to another time zone. Each text is made again, also one that has hours until its next change. */
export const NewZone: Story = { args: { kind: 'clock', value: NOW - 3 * MINUTE }, play: async () => {
  const { getTimezoneOffset, toLocaleString } = Date.prototype
  Object.assign(Date.prototype, { getTimezoneOffset: () => 777, toLocaleString: () => 'The new zone' })
  hide(true)
  hide(false)
  await waitFor(() => expect(times()).toEqual(['The new zone'])).finally(() => { Object.assign(Date.prototype, { getTimezoneOffset, toLocaleString }) })
} }
/** Posts that come and go. A test starts to count the timers before the posts are there. */
function Posts({ value }: { value: number }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="flex flex-col items-start gap-1 text-xs">
      <Button size="sm" variant="outline" onClick={() => { setShown(!shown) }}>Posts</Button>
      {shown ? <div className="flex flex-wrap gap-2">{Array.from({ length: 40 }, (_, index) => <TimeText key={index} value={value} />)}</div> : null}
    </div>
  )
}
/** Shows the posts and takes them away, and looks at the open timers of `ms`. */
const oneTimer = (ms: number): NonNullable<Story['play']> => async ({ canvas }) => {
  const open = new Set<unknown>()
  const { setTimeout: set, clearTimeout: clear } = globalThis
  globalThis.setTimeout = ((run: () => void, wait?: number) => {
    const timer = set(run, wait)
    if (wait === ms) open.add(timer)
    return timer
  }) as typeof setTimeout
  globalThis.clearTimeout = (timer) => { open.delete(timer); clear(timer) }
  try {
    await userEvent.click(canvas.getByRole('button', { name: 'Posts' }))
    await waitFor(() => expect(times()).toHaveLength(40))
    await waitFor(() => expect(open.size).toBe(1))
    await userEvent.click(canvas.getByRole('button', { name: 'Posts' }))
    await waitFor(() => expect(open.size).toBe(0))
  } finally {
    Object.assign(globalThis, { setTimeout: set, clearTimeout: clear })
  }
}
/** 40 times share one timer. */
export const OneTimer: Story = { render: () => <Posts value={NOW - 4 * MINUTE + 41_357} />, play: oneTimer(41_357) }
/** The text changes in 50 minutes, and the timer still looks each minute: the machine can sleep. */
export const LooksEachMinute: Story = { render: () => <Posts value={NOW - 3 * HOUR - 10 * MINUTE} />, play: oneTimer(MINUTE) }
/** It stops at 0:00, and it tells the page one time. */
export const Ends: Story = { render: function Render() {
  const [ends, setEnds] = useState(0)
  // A page draws again at the end, and its function is a new one each time.
  return <TimeText kind="countdown" value={NOW + 50} className={`ends-${String(ends)}`} onEnd={() => { onEnd(); setEnds(ends + 1) }} />
}, play: async () => {
  await expect(times()).toEqual(['0:01'])
  await expect(onEnd).not.toHaveBeenCalled()
  clock.now = NOW + 50
  await waitFor(() => expect(times()).toEqual(['0:00']))
  await waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1))
  clock.now = NOW + DAY
  await wait(100)
  await expect(times()).toEqual(['0:00'])
  await expect(onEnd).toHaveBeenCalledTimes(1)
} }
/** The moment was over before the countdown came into the page. */
export const EndedBefore: Story = { args: { kind: 'countdown', value: NOW - MINUTE, onEnd }, play: async () => {
  await wait(50)
  await expect(times()).toEqual(['0:00'])
  await expect(onEnd).not.toHaveBeenCalled()
} }
/** The host gives a new moment, long after the last change of the text. */
export const NewValue: Story = {
  render: function Render() {
    const [value, setValue] = useState(NOW - 3 * HOUR)
    return <div className="flex items-center gap-2 text-sm"><TimeText value={value} /><Button size="sm" variant="outline" onClick={() => { setValue(Date.now()) }}>Save</Button></div>
  },
  play: async ({ canvas }) => {
    await expect(times()).toEqual([ago(-3, 'hour')])
    clock.now = NOW + 40 * MINUTE
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(times()).toEqual([just()])
  },
}
/** A value that is no time breaks nothing, and the console tells the agent. */
export const BadValue: Story = {
  args: { value: 'next Tuesday' },
  beforeEach: () => {
    const log = spyOn(console, 'error').mockImplementation(() => {})
    return () => { log.mockRestore() }
  },
  play: async () => {
    await expect(times()).toEqual(['–'])
    await expect(document.querySelector('[data-brne=time-text]')).not.toHaveAttribute('datetime')
    await expect(console.error).toHaveBeenCalledWith(expect.stringContaining('its value is no time'), 'next Tuesday')
  },
}
