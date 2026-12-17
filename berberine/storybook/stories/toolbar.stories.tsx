import { type ReactNode, useRef, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ConfirmButton } from '@berberine/shell/ui/confirm-button.tsx'
import { CopyButton } from '@berberine/shell/ui/copy-button.tsx'
import { Bold, Italic, List, Pencil, Trash2, Undo2 } from '@berberine/shell/ui/icons.tsx'
import { Toggle } from '@berberine/shell/ui/toggle.tsx'
import { Toolbar, ToolbarSeparator } from '@berberine/shell/ui/toolbar.tsx'
import { Tooltip } from '@berberine/shell/ui/tooltip.tsx'

const press = fn()

/** A Toggle that keeps its own state, for the stories. */
function Mark({ label, icon, off = false }: { label: string, icon: ReactNode, off?: boolean }) {
  const [pressed, setPressed] = useState(false)
  return <Toggle label={label} hideLabel icon={icon} pressed={pressed} onPressedChange={setPressed} disabled={off} />
}

const items = [
  <Mark key="bold" label="Bold" icon={<Bold />} />,
  <Mark key="italic" label="Italic" icon={<Italic />} />,
  <Mark key="list" label="List" icon={<List />} />,
  <ToolbarSeparator key="line" />,
  <Tooltip key="undo" text="Undo" shortcut="mod+z"><Button size="icon-sm" variant="outline" onClick={press}><Undo2 /></Button></Tooltip>,
  <Button key="draw" size="sm" variant="outline" onClick={press}><Pencil />Draw</Button>,
]

export default { title: 'Press/Toolbar', component: Toolbar, beforeEach: () => { press.mockClear() }, args: { label: 'Formatting', children: items } } satisfies Meta<typeof Toolbar>
type Story = StoryObj<typeof Toolbar>

const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent

export const Default: Story = {}
export const OneTabStop: Story = { decorators: [(Story) => <div className="flex flex-col gap-3"><Story /><Button size="sm">After</Button></div>], play: async ({ canvas }) => {
  await expect(canvas.getByRole('toolbar', { name: 'Formatting' })).toBeVisible()
  await userEvent.tab()
  await expect(canvas.getByRole('button', { name: 'Bold' })).toHaveFocus()
  await userEvent.tab()
  await expect(canvas.getByRole('button', { name: 'After' })).toHaveFocus()
  await userEvent.tab({ shift: true })
  for (const name of ['Italic', 'List', 'Undo', 'Draw', 'Bold']) {
    await userEvent.keyboard('{ArrowRight}')
    await expect(canvas.getByRole('button', { name })).toHaveFocus()
  }
  await userEvent.keyboard('{End}')
  await expect(canvas.getByRole('button', { name: 'Draw' })).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  await expect(press).toHaveBeenCalledTimes(1)
  await userEvent.keyboard('{Home} ')
  await expect(canvas.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
  await expect(canvas.getByRole('button', { name: 'Undo' })).toHaveFocus()
  await waitFor(async () => { await expect(canvas.getByRole('tooltip', { name: /Undo/ })).toBeVisible() })
} }
export const CopyAndConfirm: Story = { args: { label: 'Note', children: [
  <CopyButton key="copy" text="The note" hideLabel />,
  <ConfirmButton key="delete" label="Delete" hideLabel icon={<Trash2 />} onConfirm={press} />,
  <Button key="open" size="sm" variant="outline">Open</Button>,
] }, play: async ({ canvas }) => {
  await userEvent.tab()
  await expect(canvas.getByRole('button', { name: 'Copy' })).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}{Enter}')
  await expect(canvas.getByRole('button', { name: 'Delete?' })).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}')
  await expect(canvas.getByRole('button', { name: 'Open' })).toHaveFocus()
  await expect(canvas.getByRole('button', { name: 'Delete' })).toBeVisible()
  await expect(press).not.toHaveBeenCalled()
  // A held arrow key goes past the ConfirmButton.
  await userEvent.keyboard('{Home}{ArrowRight>3/}')
  await expect(canvas.getByRole('button', { name: 'Delete' })).not.toHaveFocus()
} }
/** The callback of an item focuses the editor again, and the selection is still there. */
export const ForAnEditor: Story = {
  render: function Render(args) {
    const note = useRef<HTMLTextAreaElement>(null)
    const [bold, setBold] = useState(false)
    return (
      <div className="flex flex-col gap-3">
        <Toolbar {...args}><Toggle label="Bold" hideLabel icon={<Bold />} pressed={bold} onPressedChange={(next) => { setBold(next); note.current?.focus() }} /></Toolbar>
        <textarea ref={note} aria-label="Note" className="rounded-md border border-input p-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus" defaultValue="Some words" />
      </div>
    )
  },
  play: async ({ canvas }) => {
    const note = canvas.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' })
    note.setSelectionRange(0, 4)
    await userEvent.click(canvas.getByRole('button', { name: 'Bold' }))
    await expect(canvas.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true')
    await expect(note).toHaveFocus()
    await expect([note.selectionStart, note.selectionEnd]).toEqual([0, 4])
  },
}
export const OneItemOff: Story = { args: { children: [
  <Button key="back" size="sm" variant="outline" onClick={press} disabled>Back</Button>,
  <Mark key="bold" label="Bold" icon={<Bold />} off />,
  <span key="count" className="text-xs tabular-nums">1 / 3</span>,
  <Button key="draw" size="sm" variant="outline" onClick={press}>Draw</Button>,
] }, play: async ({ canvas }) => {
  await userEvent.tab()
  await expect(focused()).toBe('Draw')
  await userEvent.keyboard('{ArrowRight}')
  const back = canvas.getByRole('button', { name: 'Back' })
  await expect(back).toHaveFocus()
  await expect(back).toHaveAttribute('aria-disabled', 'true')
  await userEvent.keyboard('{Enter} ')
  await userEvent.click(back, { pointerEventsCheck: 0 })
  await expect(press).not.toHaveBeenCalled()
} }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas }) => {
  await userEvent.tab()
  for (const button of canvas.getAllByRole('button')) {
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button, { pointerEventsCheck: 0 })
  }
  await expect(canvas.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'false')
  await expect(press).not.toHaveBeenCalled()
} }
/** A long row wraps in a small window. */
export const Wraps: Story = { args: { children: ['Headings', 'Quotes', 'Numbered list', 'Bulleted list', 'Code', 'Links', 'Undo', 'Redo'].map((name) => <Button key={name} size="sm" variant="outline">{name}</Button>) } }
