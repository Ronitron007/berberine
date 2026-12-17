import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ClosableTabs } from '@berberine/shell/ui/closable-tabs.tsx'
import { Dialog } from '@berberine/shell/ui/dialog.tsx'
import { bar, cross, few, field, file, Files, frames, grab, item, items, left, many, mark, names, opened, page, shows, tab } from './closable-tabs.page.tsx'

const calls = { open: fn(), close: fn(), rename: fn(), move: fn() }
/** A page that refuses each change. */
const refuses = { onValueChange: calls.open, onClose: calls.close, onRename: calls.rename, onMove: calls.move }

export default { title: 'Move/ClosableTabs', component: ClosableTabs, beforeEach: () => { for (const call of Object.values(calls)) call.mockClear() }, render: () => <Files /> } satisfies Meta<typeof ClosableTabs>
type Story = StoryObj<typeof ClosableTabs>

export const Default: Story = {}

export const OpensATab: Story = { play: async ({ canvas }) => {
  await expect(canvas.getByRole('tablist', { name: 'Open files' })).toBeVisible()
  await userEvent.click(tab('ideas.md'))
  await expect(opened()).toBe('notes/ideas.md')
  await expect(tab('ideas.md')).toHaveAttribute('aria-selected', 'true')
  // The arrow keys move only the focus, because an open can take time.
  await userEvent.keyboard('{ArrowRight}')
  await expect(tab('todo.txt')).toHaveFocus()
  await expect(opened()).toBe('notes/ideas.md')
  await userEvent.keyboard('{Enter}')
  await expect(opened()).toBe('todo.txt')
} }

/** The bar has one tab stop, also when no tab is active. */
export const NoActiveTab: Story = { render: () => <Files open="closed.md" />, play: async () => {
  await userEvent.tab()
  await expect(tab('plan.md')).toHaveFocus()
  await userEvent.tab()
  await expect(document.activeElement).toHaveAttribute('data-brne', 'closable-tabs-add')
} }

export const Closes: Story = { play: async ({ canvas }) => {
  const text = canvas.getByRole('textbox', { name: 'Text' })
  text.focus()
  // The button takes no focus, so a person writes on.
  await userEvent.click(cross('ideas.md'))
  await expect(names()).toEqual(['plan.md', 'todo.txt'])
  await expect(opened()).toBe('notes/plan.md')
  await expect(text).toHaveFocus()
  // The active tab: the next one takes its place, and the focus.
  tab('plan.md').focus()
  await userEvent.keyboard('{Delete}')
  await waitFor(() => expect(tab('todo.txt')).toHaveFocus())
  await expect(opened()).toBe('todo.txt')
  await userEvent.keyboard('{Backspace}')
  await waitFor(() => expect(document.activeElement).toHaveAttribute('data-brne', 'closable-tabs-add'))
  await expect(opened()).toBe('No file is open.')
  await userEvent.keyboard('{Enter}')
  await expect(opened()).toBe('untitled-1.md')
} }

/** An agent closes the tab that has the focus. */
export const ClosedByThePage: Story = { play: async () => {
  await userEvent.click(tab('todo.txt'))
  page.set({ tabs: few.slice(0, 2), open: 'notes/plan.md' })
  await waitFor(() => expect(tab('ideas.md')).toHaveFocus())
} }

export const Adds: Story = { render: () => <Files start={many} open="src/main.ts" />, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'New tab' }))
  await expect(opened()).toBe('untitled-11.md')
  await waitFor(() => expect(shows('untitled-11.md')).toBe(true))
} }

/** The bar scrolls to the active tab, also when an agent opens it. */
export const ManyTabs: Story = { render: () => <Files start={many} open="docs/plan.md" />, play: async () => {
  await waitFor(() => expect(shows('plan.md')).toBe(true))
  page.set({ open: 'src/main.ts' })
  await waitFor(() => expect(shows('main.ts')).toBe(true))
  await userEvent.tab()
  for (const [key, name] of [['{End}', 'z.css'], ['{ArrowLeft}', 'kit-components.md'], ['{Home}', 'main.ts']] as const) {
    await userEvent.keyboard(key)
    await waitFor(() => expect(tab(name)).toHaveFocus())
    await expect(shows(name)).toBe(true)
  }
} }

/** A long name is cut off, and the tooltip shows all of it. A short name with no hint has no tooltip. */
export const LongName: Story = { render: () => <Files start={[{ value: '1', label: 'a-very-long-name-for-one-small-file.spec.ts' }, { value: '2', label: 'b.ts' }]} />, play: async ({ canvas }) => {
  await expect(items()[0]?.offsetWidth).toBeLessThan(180)
  await userEvent.tab()
  await waitFor(() => expect(canvas.getByRole('tooltip')).toHaveTextContent('a-very-long-name-for-one-small-file.spec.ts'))
  await userEvent.keyboard('{ArrowRight}')
  await waitFor(() => expect(canvas.queryByRole('tooltip')).toBeNull())
} }

export const Renames: Story = { play: async () => {
  await userEvent.dblClick(tab('ideas.md'))
  await expect(field()).toHaveFocus()
  // The ending of the file name stays.
  await userEvent.keyboard('thoughts{Enter}')
  await expect(names()).toEqual(['plan.md', 'thoughts.md', 'todo.txt'])
  await expect(tab('thoughts.md')).toHaveFocus()
  await userEvent.keyboard('{F2}lost{Escape}')
  await expect(names()).toEqual(['plan.md', 'thoughts.md', 'todo.txt'])
  await expect(tab('thoughts.md')).toHaveFocus()
  // A press outside keeps the name, and the focus goes there.
  await userEvent.keyboard('{F2}kept')
  await userEvent.click(document.querySelector('textarea')!)
  await expect(names()).toEqual(['plan.md', 'kept.md', 'todo.txt'])
  await expect(document.querySelector('textarea')).toHaveFocus()
} }

export const RenameField: Story = { play: async () => {
  tab('plan.md').focus()
  await userEvent.keyboard('{F2}')
  await expect(field()).toHaveFocus()
} }

/** The end of the rename moves the next tabs. It waits for the click, so the pressed tab stays under the pointer. */
export const PressAfterARename: Story = { render: () => <Files onRename={(value, label) => { page.set({ tabs: page.tabs.map((one) => (one.value === value ? file(`notes/${label}`) : one)) }) }} />, play: async () => {
  await userEvent.dblClick(tab('plan.md'))
  await userEvent.keyboard('a')
  const before = left(item('ideas.md'))
  // One user for both, so that the second call knows the pressed button.
  const user = userEvent.setup()
  await user.pointer({ keys: '[MouseLeft>]', target: tab('ideas.md') })
  await frames()
  await expect(left(item('ideas.md'))).toBe(before)
  await user.pointer({ keys: '[/MouseLeft]', target: tab('ideas.md') })
  await waitFor(() => expect(names()).toEqual(['a.md', 'ideas.md', 'todo.txt']))
  await expect(opened()).toBe('notes/ideas.md')
} }

/** A press outside the bar finds the new name, and the tabs that it closes stay closed. */
export const PressOutsideAfterARename: Story = { render: () => {
  const [files, setFiles] = useState(few)
  return (
    <div className="flex flex-col items-start gap-2">
      <ClosableTabs label="Open files" tabs={files} value={files[0]?.value ?? null} onValueChange={calls.open} onClose={calls.close} onRename={(value, label) => { setFiles(files.map((one) => (one.value === value ? { ...one, label } : one))) }} />
      <Button size="sm" onClick={() => { calls.move(files.map((one) => one.label)) }}>Save</Button>
      <Button size="sm" onClick={() => { setFiles([]) }}>Close all</Button>
    </div>
  )
}, play: async ({ canvas }) => {
  await userEvent.dblClick(tab('plan.md'))
  await userEvent.keyboard('mine')
  await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
  await expect(calls.move.mock.calls).toEqual([[['mine.md', 'ideas.md', 'todo.txt']]])
  await userEvent.dblClick(tab('mine.md'))
  await userEvent.keyboard('lost')
  await userEvent.click(canvas.getByRole('button', { name: 'Close all' }))
  await frames()
  await expect(names()).toEqual([])
} }

/** The bar follows the end of a long new name. */
export const LongNewName: Story = { play: async () => {
  await userEvent.dblClick(tab('todo.txt'))
  await userEvent.keyboard('a-much-longer-name-for-it')
  await expect(field()!.getBoundingClientRect().right).toBeLessThanOrEqual(bar().getBoundingClientRect().right - 5)
} }

/** The page refuses a name, so the old name shows again. The same name and an empty name do not reach the page. */
export const RefusesANewName: Story = { render: () => <Files {...refuses} />, play: async () => {
  await userEvent.dblClick(tab('plan.md'))
  await userEvent.keyboard('todo{Enter}')
  await expect(calls.rename.mock.calls).toEqual([['notes/plan.md', 'todo.md']])
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
  await userEvent.keyboard('{F2}{Enter}')
  await expect(tab('plan.md')).toHaveFocus()
  await userEvent.keyboard('{F2}{Control>}a{/Control}{Backspace}  {Enter}')
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
  await expect(calls.rename).toHaveBeenCalledTimes(1)
} }

/** The page gives a new `value` with the new name, as the path of a file that moved. */
export const NewNameIsANewValue: Story = {
  render: () => <Files onRename={(value, label) => { page.set({ tabs: page.tabs.map((one) => (one.value === value ? file(`notes/${label}`) : one)), open: `notes/${label}` }) }} />,
  play: async () => {
    await userEvent.click(tab('ideas.md'))
    await userEvent.keyboard('{F2}thoughts{Enter}')
    await waitFor(() => expect(tab('thoughts.md')).toHaveFocus())
    await expect(tab('thoughts.md')).toHaveAttribute('aria-selected', 'true')
  },
}

/** The page changes its tabs while a person types a name. */
export const PageChangesDuringARename: Story = { play: async () => {
  await userEvent.dblClick(tab('ideas.md'))
  await userEvent.keyboard('mine')
  page.set({ tabs: [file('notes/new.md'), { ...few[1]!, label: 'theirs.md' }, ...few.slice(2)] })
  await frames()
  await expect(field()).toHaveFocus()
  await expect(field()).toHaveValue('mine.md')
  // The tab goes away, and the name with it. A tab with the same value opens with its name.
  page.set({ tabs: few.slice(2), open: 'todo.txt' })
  await waitFor(() => expect(tab('todo.txt')).toHaveFocus())
  page.set({ tabs: few })
  await waitFor(() => expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt']))
  // The bar turns off, or goes away, during a rename.
  await userEvent.keyboard('{F2}lost')
  page.set({ off: true })
  await waitFor(() => expect(tab('todo.txt')).toHaveFocus())
  page.set({ off: false })
  await frames()
  await userEvent.keyboard('{F2}lost')
  page.set({ gone: true })
  await frames()
  page.set({ gone: false })
  await waitFor(() => expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt']))
} }

export const Drags: Story = { play: async () => {
  const first = await grab('plan.md')
  await first.to(3)
  await expect(mark()).toBeNull()
  await first.to(97)
  // The tab follows the pointer, the next tab makes room, and the mark shows the place between them and the last one.
  await expect(item('plan.md')).toHaveAttribute('data-dragging')
  await expect(mark()).toBeVisible()
  await waitFor(() => expect(left(item('ideas.md'))).toBeLessThan(left(bar()) + 10))
  await expect(Math.abs(left(mark()!) - item('ideas.md').getBoundingClientRect().right)).toBeLessThan(4)
  await expect(Math.abs(mark()!.offsetWidth - item('plan.md').offsetWidth)).toBeLessThan(1)
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
  await first.drop()
  await expect(mark()).toBeNull()
  await expect(names()).toEqual(['ideas.md', 'plan.md', 'todo.txt'])
  const last = await grab('todo.txt')
  await last.to(-230)
  await last.drop()
  await expect(names()).toEqual(['todo.txt', 'ideas.md', 'plan.md'])
  // A drag opens no tab.
  await expect(opened()).toBe('notes/plan.md')
} }

/** The bar during a drag, for a look at it. */
export const DuringADrag: Story = { play: async () => {
  const drag = await grab('plan.md')
  await drag.to(70)
  await expect(mark()).toBeVisible()
} }

export const EscapeCancelsADrag: Story = { play: async () => {
  const drag = await grab('plan.md')
  await drag.to(100)
  await expect(mark()).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect(mark()).toBeNull()
  await drag.to(40)
  await drag.drop()
  await expect(mark()).toBeNull()
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
} }

/** A drag near the end of the bar scrolls it, also when the pointer is below the bar. */
export const DragScrolls: Story = { render: () => <Files start={many} open="src/main.ts" />, play: async () => {
  const drag = await grab('main.ts')
  await drag.to(225, 60)
  await waitFor(() => expect(bar().scrollLeft).toBe(bar().scrollWidth - bar().clientWidth), { timeout: 4000 })
  await expect(left(item('main.ts'))).toBeGreaterThan(left(bar()))
  // Back near the other end, which is where the press was.
  await drag.to(-220)
  await waitFor(() => expect(bar().scrollLeft).toBe(0), { timeout: 4000 })
  await drag.to(220)
  await waitFor(() => expect(bar().scrollLeft).toBe(bar().scrollWidth - bar().clientWidth), { timeout: 4000 })
  await drag.drop()
  await expect(names().at(-1)).toBe('main.ts')
} }

export const RefusesAMove: Story = { render: () => <Files {...refuses} />, play: async () => {
  const drag = await grab('plan.md')
  await drag.to(100)
  await drag.drop()
  await expect(calls.move.mock.calls).toEqual([['notes/plan.md', 1]])
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
  await waitFor(() => expect(left(item('plan.md'))).toBeLessThan(left(bar()) + 10))
  // A drop at its own place is no move. It is a press that slipped, so it opens the tab.
  const back = await grab('ideas.md')
  await back.to(10)
  await back.drop()
  await expect(calls.move).toHaveBeenCalledTimes(1)
  await expect(calls.open.mock.calls).toEqual([['notes/ideas.md']])
} }

/** The page opens, closes, and moves tabs during a drag. */
export const PageChangesDuringADrag: Story = { play: async () => {
  const drag = await grab('plan.md')
  await drag.to(100)
  page.set({ tabs: [file('a.md'), ...few] })
  await frames()
  await expect(mark()).toBeVisible()
  await drag.drop()
  await expect(names()).toHaveLength(4)
  await expect(names()[0]).toBe('a.md')
  // The tab of the drag goes away.
  const gone = await grab('ideas.md')
  await gone.to(30)
  page.set({ tabs: few.filter((one) => one.label !== 'ideas.md') })
  await frames()
  await expect(mark()).toBeNull()
  await gone.drop()
  await expect(names()).toEqual(['plan.md', 'todo.txt'])
  // The bar turns off, and then it goes away.
  const off = await grab('plan.md')
  await off.to(30)
  page.set({ off: true })
  await waitFor(() => expect(mark()).toBeNull())
  page.set({ off: false })
  await frames()
  const away = await grab('plan.md')
  await away.to(100)
  page.set({ gone: true })
  await frames()
  await away.drop()
  page.set({ gone: false })
  await waitFor(() => expect(names()).toEqual(['plan.md', 'todo.txt']))
  await expect(mark()).toBeNull()
} }

export const MovesWithKeys: Story = { render: () => <Files start={many} open="src/main.ts" />, play: async () => {
  await userEvent.tab()
  await userEvent.keyboard('{Alt>}{ArrowRight}{ArrowRight}{ArrowRight}{/Alt}')
  await expect(names().indexOf('main.ts')).toBe(3)
  await expect(tab('main.ts')).toHaveFocus()
  await waitFor(() => expect(shows('main.ts')).toBe(true))
  await waitFor(() => expect(document.querySelector('[data-ui-sdk-announcer]')).toHaveTextContent('main.ts, 4 of 10'))
  await userEvent.keyboard('{Alt>}{ArrowLeft>5/}{/Alt}')
  await expect(names()[0]).toBe('main.ts')
} }

/** Escape ends the rename or the drag, and the Dialog around the bar stays open. */
export const InADialog: Story = { render: () => <Dialog label="Open" title="Files"><Files /></Dialog>, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Open' }))
  await waitFor(() => expect(tab('plan.md')).toBeVisible())
  await userEvent.dblClick(tab('plan.md'))
  await userEvent.keyboard('lost{Escape}')
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
  await expect(canvas.getByRole('dialog')).toBeVisible()
  const drag = await grab('plan.md')
  await drag.to(100)
  await expect(mark()).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect(mark()).toBeNull()
  await drag.drop()
  await expect(canvas.getByRole('dialog')).toBeVisible()
  await expect(names()).toEqual(['plan.md', 'ideas.md', 'todo.txt'])
} }

/** With no `onAdd`, `onRename`, and `onMove`, the tabs only open and close. */
export const OnlyCloses: Story = { render: () => <ClosableTabs label="Open files" tabs={few} value="todo.txt" onValueChange={calls.open} onClose={calls.close} />, play: async ({ canvas }) => {
  await expect(canvas.queryByRole('button')).toBeNull()
  await userEvent.dblClick(tab('todo.txt'))
  await userEvent.keyboard('{F2}')
  await expect(field()).toBeNull()
  const drag = await grab('todo.txt')
  await drag.to(-100)
  await expect(mark()).toBeNull()
  await drag.drop()
  await userEvent.click(cross('todo.txt'))
  await userEvent.click(cross('plan.md'))
  await expect(calls.close.mock.calls).toEqual([['todo.txt', 'notes/ideas.md'], ['notes/plan.md', 'todo.txt']])
  await expect(calls.open).not.toHaveBeenCalled()
} }

export const Disabled: Story = { render: () => <Files {...refuses} disabled />, play: async () => {
  await userEvent.tab()
  await expect(tab('plan.md')).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}{Enter}{Delete}{F2}{Alt>}{ArrowRight}{/Alt}')
  await expect(tab('ideas.md')).toHaveFocus()
  await expect(tab('ideas.md')).toHaveAttribute('aria-disabled', 'true')
  await userEvent.dblClick(tab('todo.txt'), { pointerEventsCheck: 0 })
  await userEvent.click(cross('todo.txt'), { pointerEventsCheck: 0 })
  await expect(field()).toBeNull()
  for (const call of Object.values(calls)) await expect(call).not.toHaveBeenCalled()
} }
