import { type ReactNode, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { DatePicker } from '@berberine/shell/ui/date-picker.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { SplitView } from '@berberine/shell/ui/split-view.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'

const change = fn()
const scenes = ['The solar system', 'A bridge', 'The inside of a watch', 'A cell']

/** The side of the stories: a field, and one button for each scene. */
function Scenes({ onPick }: { onPick?: (scene: string) => void }) {
  const [note, setNote] = useState('')
  return (
    <div className="flex flex-col items-start gap-1">
      {scenes.map((scene) => <Button key={scene} size="sm" variant="ghost" onClick={() => { onPick?.(scene) }}>{scene}</Button>)}
      <Textarea className="w-full" label="Note" value={note} onValueChange={setNote} />
    </div>
  )
}

/** The window of the page. A test changes its width, as a person does. */
const Frame = ({ width, children }: { width: number, children: ReactNode }) => <div className="overflow-x-auto"><div data-testid="window" style={{ width, height: 260 }}>{children}</div></div>
const main = <div className="flex flex-col items-start gap-2 text-sm"><Button size="sm">Play</Button>The scene</div>

export default { title: 'Layout/SplitView', component: SplitView, beforeEach: () => { change.mockClear() }, args: { label: 'History', side: <Scenes />, children: main, onOpenChange: change } } satisfies Meta<typeof SplitView>
type Story = StoryObj<typeof SplitView>

const side = () => document.querySelector('aside')!
const opener = () => document.querySelector<HTMLElement>('[data-brne=split-view-open]')
const resize = (width: number) => { document.querySelector<HTMLElement>('[data-testid=window]')!.style.width = `${String(width)}px` }
const edge = () => document.querySelector('[data-brne=split-view]')!.getBoundingClientRect().right
const open = async () => {
  await expect(side()).not.toHaveAttribute('inert')
  await expect(Math.round(side().getBoundingClientRect().right)).toBe(Math.round(edge()))
}
const closed = async () => {
  await expect(side()).toHaveAttribute('inert')
  await expect(side().getBoundingClientRect().left).toBeGreaterThanOrEqual(edge())
}

/** It fills the window. Make the window wider, and the side shows beside the main area. */
export const InAPage: Story = { parameters: { docs: { story: { inline: false, iframeHeight: 300 } } }, render: (args) => <Page flush top={<h1 className="m-0 text-sm font-semibold">Scenes</h1>}><SplitView {...args} /></Page> }

export const Narrow: Story = { render: (args) => <Frame width={288}><SplitView {...args} /></Frame>, play: async ({ canvas }) => {
  await closed()
  const before = canvas.getByText('The scene').getBoundingClientRect().width
  await userEvent.tab()
  await expect(opener()).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  await waitFor(open)
  await expect(opener()).toHaveAttribute('aria-expanded', 'true')
  await expect(canvas.getByRole('button', { name: 'Close History' })).toHaveFocus()
  // The side lies over the main area, so the main area keeps its size. Nobody can reach it there.
  await expect(canvas.getByText('The scene').getBoundingClientRect().width).toBe(before)
  await expect(canvas.getByRole('button', { name: 'Play' }).closest('[inert]')).not.toBeNull()
  await userEvent.type(canvas.getByRole('textbox', { name: 'Note' }), 'Keep')
  await userEvent.keyboard('{Escape}')
  await waitFor(closed)
  await waitFor(() => expect(opener()).toHaveFocus())
  // The side kept its text.
  await userEvent.click(opener()!)
  await waitFor(open)
  await expect(canvas.getByRole('textbox', { name: 'Note' })).toHaveValue('Keep')
  await userEvent.click(canvas.getByRole('button', { name: 'Close History' }))
  await waitFor(closed)
  await expect(change.mock.calls).toEqual([[true], [false], [true], [false]])
} }
export const NarrowAndOpen: Story = { args: { defaultOpen: true }, render: (args) => <Frame width={288}><SplitView {...args} /></Frame>, play: async () => { await waitFor(open) } }
/** A press on the main area closes the side, and does nothing else. */
export const PressOutside: Story = { args: { defaultOpen: true, flush: true, children: <button type="button" className="h-60 w-full text-start text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus" onClick={change}>The scene</button> }, render: (args) => <Frame width={288}><SplitView {...args} /></Frame>, play: async () => {
  await waitFor(open)
  const box = document.querySelector('[data-brne=split-view]')!.getBoundingClientRect()
  await userEvent.click(document.elementFromPoint(box.left + 10, box.top + 100)!)
  await waitFor(closed)
  await expect(change.mock.calls).toEqual([[false]])
} }

/** A popup of the side belongs to the side: a press in it and its Escape leave the side open. */
export const PopupInTheSide: Story = {
  args: { defaultOpen: true },
  render: function Render(args) {
    const [day, setDay] = useState<string | null>('2026-10-12')
    return <Frame width={288}><SplitView {...args} side={<DatePicker label="Day" value={day} onValueChange={setDay} />}><p className="m-0 text-sm" data-testid="day">{day}</p></SplitView></Frame>
  },
  play: async ({ canvas }) => {
    await waitFor(open)
    const trigger = canvas.getByRole('button', { name: 'Day, choose a day' })
    const popup = () => screen.queryByRole('dialog', { name: 'Day' })
    await userEvent.click(trigger)
    await userEvent.click(await screen.findByRole('gridcell', { name: /October 15, 2026/u }))
    await waitFor(() => expect(popup()).toBeNull())
    await expect(canvas.getByTestId('day')).toHaveTextContent('2026-10-15')
    await open()
    await userEvent.click(trigger)
    await waitFor(() => expect(popup()).toBeVisible())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(popup()).toBeNull())
    await open()
    await userEvent.keyboard('{Escape}')
    await waitFor(closed)
  },
}

export const Wide: Story = { parameters: { wide: true }, render: (args) => <Frame width={640}><SplitView {...args} /></Frame>, play: async ({ canvas }) => {
  await open()
  await expect(opener()).toBeNull()
  const line = canvas.getByRole('separator', { name: 'Resize History' })
  const before = side().getBoundingClientRect().width
  await expect(Math.round(before)).toBe(224)
  line.focus()
  await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
  await waitFor(() => expect(side().getBoundingClientRect().width).toBeGreaterThan(before + 40))
  await userEvent.keyboard('{End}')
  await waitFor(() => expect(Math.round(side().getBoundingClientRect().width)).toBe(160))
  await userEvent.keyboard('{Home}')
  await waitFor(() => expect(Math.round(side().getBoundingClientRect().width)).toBe(383))
} }

/** The window gets narrow and wide again. The side keeps its width and its text, and the focus stays in the part. */
export const WindowChanges: Story = { parameters: { wide: true }, render: (args) => <Frame width={640}><SplitView {...args} /></Frame>, play: async ({ canvas }) => {
  canvas.getByRole('separator').focus()
  await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
  const width = side().getBoundingClientRect().width
  await userEvent.type(canvas.getByRole('textbox', { name: 'Note' }), 'Keep')
  resize(288)
  await waitFor(closed)
  await waitFor(() => expect(opener()).toHaveFocus())
  await userEvent.keyboard('{Enter}')
  await waitFor(open)
  resize(640)
  await waitFor(() => expect(opener()).toBeNull())
  await expect(side().getBoundingClientRect().width).toBe(width)
  await expect(canvas.getByRole('textbox', { name: 'Note' })).toHaveValue('Keep')
  await expect(side()).toHaveFocus()
  // It is closed again in a narrow window.
  resize(288)
  await waitFor(closed)
  await expect(change.mock.calls).toEqual([[true], [false]])
} }

/** The page closes the side after a choice. */
export const PageOwnsTheState: Story = {
  render: function Render(args) {
    const [shown, setShown] = useState(false)
    const [scene, setScene] = useState(scenes[0])
    return <Frame width={288}><SplitView {...args} open={shown} onOpenChange={setShown} side={<Scenes onPick={(next) => { setScene(next); setShown(false) }} />}><p className="m-0 text-sm" data-testid="scene">{scene}</p></SplitView></Frame>
  },
  play: async ({ canvas }) => {
    await userEvent.click(opener()!)
    await userEvent.click(await canvas.findByRole('button', { name: 'A bridge' }))
    await waitFor(closed)
    await expect(canvas.getByTestId('scene')).toHaveTextContent('A bridge')
    await waitFor(() => expect(opener()).toHaveFocus())
  },
}
/** The page refuses each change, so the side stays closed. */
export const RefusesAChange: Story = { args: { open: false }, render: (args) => <Frame width={288}><SplitView {...args} /></Frame>, play: async () => {
  await userEvent.click(opener()!)
  await expect(change.mock.calls).toEqual([[true]])
  await closed()
  await expect(opener()).toHaveFocus()
} }
