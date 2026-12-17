import { StrictMode, useEffect, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { PlayerBar, type PlayerBarProps } from '@berberine/shell/ui/player-bar.tsx'

const seek = fn()
const play = fn()
const speed = fn()

export default { title: 'Content/PlayerBar', component: PlayerBar, beforeEach: () => { for (const call of [seek, play, speed]) call.mockClear() }, args: { label: 'Morning news', playing: false, position: 65, duration: 200, onPlayingChange: play, onSeek: seek, onSpeedChange: speed } } satisfies Meta<typeof PlayerBar>
type Story = StoryObj<typeof PlayerBar>

const part = (name: string) => document.querySelector<HTMLElement>(`[data-brne=player-bar-${name}]`)!
const thumb = () => part('thumb').getBoundingClientRect()
const track = () => part('thumb').parentElement!.getBoundingClientRect()
/** Where the thumb is on the track, from 0 to 1. */
const place = () => (thumb().left + thumb().width / 2 - track().left) / track().width
/** Gives the player of a test another length. */
let next: (length: number) => void
const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms) })

/** Presses the thumb and moves the pointer. `userEvent` gives no pointer that moves with a pressed button. */
async function grab() {
  const target = part('thumb')
  const at = { x: thumb().left + 2, y: thumb().top + 4 }
  const send = (type: string, buttons: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons, clientX: at.x, clientY: at.y }))
  send('pointerdown', 1)
  await pause(40)
  return {
    to: async (fraction: number) => { at.x = track().left + fraction * track().width; send('pointermove', 1); await pause(40) },
    drop: async () => { send('pointerup', 0); await pause(40) },
  }
}

/** A page that plays. `late` is the time until it takes a jump, in ms. */
function Player({ late = 0, ...args }: PlayerBarProps & { late?: number }) {
  const [position, setPosition] = useState(args.position)
  const [playing, setPlaying] = useState(args.playing)
  const [rate, setRate] = useState(1)
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => { setPosition((now) => Math.min(now + 0.1 * rate, args.duration ?? Infinity)) }, 100)
    return () => { clearInterval(timer) }
  }, [playing, rate, args.duration])
  return (
    <PlayerBar
      {...args}
      position={position}
      playing={playing}
      speed={rate}
      onPlayingChange={(next) => { play(next); setPlaying(next) }}
      onSeek={(to) => { seek(to); if (late === 0) setPosition(to); else setTimeout(() => { setPosition(to) }, late) }}
      onSpeedChange={(next) => { speed(next); setRate(next) }}
    />
  )
}

export const Default: Story = { render: (args) => <StrictMode><Player {...args} /></StrictMode>, play: async ({ canvas }) => {
  await expect(canvas.getByRole('group', { name: 'Morning news' })).toBeVisible()
  await expect(canvas.getByRole('slider', { name: 'Position' })).toHaveAttribute('aria-valuetext', '1:05 of 3:20')
  await userEvent.click(canvas.getByRole('button', { name: 'Play' }))
  await waitFor(() => expect(part('time')).toHaveTextContent('1:06'), { timeout: 3000 })
  await userEvent.click(canvas.getByRole('button', { name: 'Pause' }))
  await expect(play.mock.calls).toEqual([[true], [false]])
  await expect(part('left')).toHaveTextContent('−2:14')
} }

/** The thumb stays with the pointer, also while the sound plays on. The callback comes one time, at the end. */
export const Drag: Story = { args: { playing: true }, render: (args) => <Player {...args} />, play: async () => {
  const held = await grab()
  const before = place()
  await pause(600)
  // A pressed thumb does not move with the sound.
  await expect(place()).toBe(before)
  await held.to(0.5)
  await held.to(0.8)
  await expect(place()).toBeCloseTo(0.8, 1)
  const at = place()
  await pause(400)
  await expect(place()).toBe(at)
  await expect(part('time')).toHaveTextContent(/^2:[34]\d$/u)
  await expect(seek).not.toHaveBeenCalled()
  await held.drop()
  await expect(seek).toHaveBeenCalledTimes(1)
  await expect(seek.mock.lastCall![0]).toBeGreaterThan(155)
  await pause(400)
  await expect(place()).toBeGreaterThanOrEqual(at)
} }

/** A key that goes up during a drag, such as Shift after a screenshot, does not let the thumb go. */
export const KeyDuringADrag: Story = { play: async () => {
  const held = await grab()
  await held.to(0.8)
  await userEvent.keyboard('{Shift}')
  await pause(60)
  await expect(place()).toBeCloseTo(0.8, 1)
  await held.drop()
  await expect(seek).toHaveBeenCalledTimes(1)
} }

/** The next sound loads during a drag, so its length is not known. The drag of the old sound moves nothing in the new one. */
export const SoundGoesDuringADrag: Story = { render: function Render(args) {
  const [length, setLength] = useState(200)
  next = setLength
  return <PlayerBar {...args} duration={length} position={length === 200 ? 65 : 0} />
}, play: async () => {
  const held = await grab()
  await held.to(0.8)
  next(Number.NaN)
  await pause(60)
  await held.drop()
  next(90)
  await waitFor(() => expect(part('thumb')).toBeVisible())
  await expect(place()).toBeCloseTo(0, 1)
  await expect(seek).not.toHaveBeenCalled()
} }

/** A press with no move is no jump, and the thumb goes on with the sound. */
export const PressOnTheThumb: Story = { args: { playing: true }, render: (args) => <Player {...args} />, play: async () => {
  const held = await grab()
  await pause(300)
  await held.drop()
  const at = place()
  await waitFor(() => expect(place()).toBeGreaterThan(at))
  await expect(seek).not.toHaveBeenCalled()
} }

/** The page takes a jump after 0.6 seconds. Until then its old position goes on, and the thumb does not go back. */
export const AnswersLate: Story = { args: { playing: true }, render: (args) => <Player {...args} late={600} />, play: async ({ canvas }) => {
  const held = await grab()
  await held.to(0.8)
  await held.drop()
  for (let look = 0; look < 12; look += 1) { await expect(place()).toBeGreaterThan(0.75); await pause(80) }
  // Two presses jump two times, also before the first answer.
  const from = seek.mock.lastCall![0] as number
  const back = canvas.getByRole('button', { name: 'Back 10 seconds' })
  await userEvent.click(back)
  await userEvent.click(back)
  await expect(from - (seek.mock.lastCall![0] as number)).toBeGreaterThan(17)
  await expect(from - (seek.mock.lastCall![0] as number)).toBeLessThan(21)
} }

/** The page refuses each jump, so the thumb goes back. */
export const RefusesAJump: Story = { play: async () => {
  const held = await grab()
  await held.to(0.8)
  await held.drop()
  await expect(place()).toBeCloseTo(0.8, 1)
  await waitFor(() => expect(place()).toBeCloseTo(65 / 200, 2), { timeout: 2500 })
  await expect(part('time')).toHaveTextContent('1:05')
} }

/** A jump to the end starts the next sound. The thumb does not wait there. */
export const NextSound: Story = { render: function Render(args) {
  const [sound, setSound] = useState({ position: 65, duration: 200 })
  return <PlayerBar {...args} {...sound} onSeek={(to) => { seek(to); setSound({ position: 0, duration: 90 }) }} />
}, play: async () => {
  part('thumb').querySelector('input')!.focus()
  await userEvent.keyboard('{End}')
  await expect(seek.mock.calls).toEqual([[200]])
  await expect(part('time')).toHaveTextContent('0:00')
  await expect(place()).toBeCloseTo(0, 2)
} }

/** An arrow key moves one second, and Shift with it moves as a skip button. One held key is one jump. */
export const Keys: Story = { render: (args) => <Player {...args} />, play: async () => {
  part('thumb').querySelector('input')!.focus()
  await userEvent.keyboard('{ArrowRight>3/}')
  await expect(seek.mock.calls).toEqual([[68]])
  await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
  await expect(seek.mock.lastCall).toEqual([58])
} }

export const Skip: Story = { args: { skip: 30, position: 180 }, render: (args) => <Player {...args} />, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Forward 30 seconds' }))
  // At the end there is nowhere to go.
  await userEvent.click(canvas.getByRole('button', { name: 'Forward 30 seconds' }))
  await userEvent.click(canvas.getByRole('button', { name: 'Back 30 seconds' }))
  await expect(seek.mock.calls).toEqual([[200], [170]])
} }

export const Speed: Story = { render: (args) => <Player {...args} speeds={[1, 1.5]} />, play: async ({ canvas }) => {
  for (const now of [1, 1.5]) await userEvent.click(canvas.getByRole('button', { name: `Speed ${now.toLocaleString()}×` }))
  await expect(speed.mock.calls).toEqual([[1.5], [1]])
} }

/** An audio element gives NaN before it loads, and Infinity for a stream. Nobody can drag then. The skip buttons still work. */
export const UnknownLength: Story = { args: { duration: Number.NaN }, play: async ({ canvas }) => {
  await expect(canvas.queryByRole('slider')).toBeNull()
  await expect(part('time')).toHaveTextContent('1:05')
  await expect(part('left')).toHaveTextContent('–')
  await userEvent.click(canvas.getByRole('button', { name: 'Forward 10 seconds' }))
  await expect(seek.mock.calls).toEqual([[75]])
} }

/** No length, a position after the end, a position that is no number, hours, and a short sound. */
export const Edges: Story = { render: (args) => (
  <div className="flex flex-col gap-4">
    {([[0, 0], [250, 200], [Number.NaN, 200], [3725, 36_125], [1.25, 2.5]] as const).map(([position, duration]) => <PlayerBar key={duration + position} {...args} label={String(duration)} position={position} duration={duration} />)}
  </div>
), play: async ({ canvasElement }) => {
  const texts = (name: string) => [...canvasElement.querySelectorAll(`[data-brne=player-bar-${name}]`)].map((one) => one.textContent)
  await expect(texts('time')).toEqual(['0:00', '3:20', '0:00', '1:02:05', '0:01'])
  await expect(texts('left')).toEqual(['−0:00', '−0:00', '−3:20', '−9:00:00', '−0:01'])
  for (const bar of canvasElement.querySelectorAll('[data-brne=player-bar]')) await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth)
} }

/** The sound waits for data. The button still plays and pauses. */
export const Waiting: Story = { args: { waiting: true, playing: true }, play: async ({ canvas }) => {
  await expect(canvas.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-busy', 'true')
  await userEvent.click(canvas.getByRole('button', { name: 'Pause' }))
  await expect(play.mock.calls).toEqual([[false]])
} }

export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas }) => {
  for (const button of canvas.getAllByRole('button')) await expect(button).toBeDisabled()
  await expect(canvas.queryByRole('slider')).toBeNull()
} }

/** A wide window has room for one row. */
export const Wide: Story = { parameters: { wide: true }, render: (args) => <div className="overflow-x-auto p-1.5"><div style={{ width: 600 }}><Player {...args} /></div></div>, play: async ({ canvas }) => {
  const [line, button] = [track(), canvas.getByRole('button', { name: 'Play' }).getBoundingClientRect()]
  await expect(Math.abs(line.top + line.height / 2 - button.top - button.height / 2)).toBeLessThanOrEqual(1)
} }
