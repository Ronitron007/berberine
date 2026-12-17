import { StrictMode, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor } from 'storybook/test'
import { Button } from '@berberine/shell/ui/button.tsx'
import { CodeEditor } from '@berberine/shell/ui/code-editor.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { StatusLine } from '@berberine/shell/ui/status-line.tsx'
import { contrast } from './contrast.ts'

const change = fn()
const SOURCE = `// The steps of one day.
import { useState } from 'react'

const GOAL = 8000

export function Steps({ count }: { count: number }) {
  const [open, setOpen] = useState(false)
  const done = count >= GOAL
  return (
    <button type="button" onClick={() => setOpen(!open)}>
      {done ? 'Done' : \`\${GOAL - count} steps to go\`}
    </button>
  )
}
`
const lines = (count: number) => Array.from({ length: count }, (_, index) => `line ${String(index + 1)}`).join('\n')

export default { title: 'Content/CodeEditor', component: CodeEditor, beforeEach: () => { change.mockClear() }, args: { label: 'Source', value: SOURCE, language: 'steps.tsx', onValueChange: change, className: 'h-60' } } satisfies Meta<typeof CodeEditor>
type Story = StoryObj<typeof CodeEditor>

const box = () => document.querySelector<HTMLElement>('[role=textbox]')!
const scroller = () => document.querySelector<HTMLElement>('.cm-scroller')!
const shown = () => [...box().querySelectorAll('.cm-line')].map((line) => line.textContent)
const lineOf = (text: string) => [...box().querySelectorAll('.cm-line')].find((line) => line.textContent === text)!
const marked = () => document.querySelector('[data-brne=code-editor-line]')
const button = (name: string) => [...document.querySelectorAll('button')].find((one) => one.textContent === name)!
/** The colours of a language come from a chunk of their own. */
const coloured = () => waitFor(() => expect(box().querySelector('.cm-line span')).not.toBeNull(), { timeout: 10_000 })

/** Puts the cursor after `text` in its line, as a press does. */
function cursorAfter(text: string) {
  box().focus()
  const walker = document.createTreeWalker(box(), NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const at = walker.currentNode.textContent!.indexOf(text)
    if (at >= 0) { getSelection()!.collapse(walker.currentNode, at + text.length); return }
  }
  throw new Error(`no "${text}" in the editor`)
}
/** Presses the middle of a line with the mouse. */
function pressLine(text: string) {
  const { left, top, height } = lineOf(text).getBoundingClientRect()
  for (const type of ['mousedown', 'mouseup']) lineOf(text).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, button: 0, buttons: type === 'mousedown' ? 1 : 0, clientX: left + 20, clientY: top + height / 2 }))
}
/** Writes as the keyboard does: the browser changes the page, and the editor reads it. */
async function write(text: string) {
  for (const letter of text) {
    document.execCommand('insertText', false, letter)
    await new Promise((resolve) => { setTimeout(resolve, 20) })
  }
}
/** Gives true when the editor leaves the key to the browser. The editor reads `keyCode`, which `userEvent` does not set. */
const leaves = (key: string, keyCode: number) => box().dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }))
const undo = () => userEvent.keyboard(/Mac/u.test(navigator.platform) ? '{Meta>}z{/Meta}' : '{Control>}z{/Control}')

/** A page that keeps the text, and an agent that changes it with a button. */
function Shared({ agent, ...args }: React.ComponentProps<typeof CodeEditor> & { agent: (text: string) => string }) {
  const [value, setValue] = useState(args.value)
  return (
    <div className="flex flex-col items-start gap-2">
      <CodeEditor {...args} className="h-48 w-full" value={value} onValueChange={(next) => { change(next); setValue(next) }} />
      {/* A press on it leaves the focus in the editor. */}
      <Button size="sm" variant="outline" onMouseDown={(event) => { event.preventDefault() }} onClick={() => { setValue(agent) }}>Agent writes</Button>
    </div>
  )
}

export const Default: Story = { render: function Render(args) {
  const [value, setValue] = useState(args.value)
  return <StrictMode><CodeEditor {...args} value={value} onValueChange={(next) => { change(next); setValue(next) }} /></StrictMode>
}, play: async ({ canvas }) => {
  await coloured()
  await expect(canvas.getByRole('textbox', { name: 'Source' })).toHaveAttribute('aria-multiline', 'true')
  cursorAfter('8000')
  await write('0')
  await waitFor(() => expect(change).toHaveBeenLastCalledWith(SOURCE.replace('8000', '80000')))
  await expect(change).toHaveBeenCalledTimes(1)
} }

/** It fills the middle of a Page, with no border and no space around it. */
export const InAPage: Story = {
  args: { flush: true, value: SOURCE.repeat(3) },
  parameters: { docs: { story: { inline: false, iframeHeight: 300 } } },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <Page flush top={<h1 className="m-0 text-sm font-semibold">steps.tsx</h1>} bottom={<StatusLine text="Saved" />}><CodeEditor {...args} className="" value={value} onValueChange={setValue} /></Page>
  },
  play: async () => {
    await coloured()
    const middle = document.querySelector('[data-brne=page-middle]')!
    await expect(middle.scrollHeight).toBe(middle.clientHeight)
    await expect(scroller().scrollHeight).toBeGreaterThan(scroller().clientHeight)
    await expect(document.querySelector('[data-brne=code-editor]')!.getBoundingClientRect().height).toBe(middle.clientHeight)
  },
}

/** A person can select and copy the text, and nothing else. */
export const ReadOnly: Story = { args: { readOnly: true }, play: async ({ canvas }) => {
  await coloured()
  await expect(canvas.getByRole('textbox')).toHaveAttribute('aria-readonly', 'true')
  cursorAfter('8000')
  await write('1')
  await userEvent.keyboard('{Enter}{Backspace}')
  await expect(lineOf('const GOAL = 8000')).toBeInTheDocument()
  await expect(change).not.toHaveBeenCalled()
} }
/** With no callback, nobody can change the text. */
export const NoCallback: Story = { render: ({ label, value }) => <CodeEditor label={label} value={value} className="h-60" />, play: async ({ canvas }) => {
  await expect(canvas.getByRole('textbox')).toHaveAttribute('aria-readonly', 'true')
} }

/** Each text colour has a contrast of 4.5 or more, also on the marked line. */
export const Contrast: Story = { args: { readOnly: true, className: '', value: '// A note\nconst kind: Map<string, number> = /a+/u\nexport class Day { count = 1; open = true }\nreturn `a${null}`', line: 3 }, render: (args) => <div className="flex flex-col gap-2">{[1, 2, 3, 4].map((line) => <CodeEditor key={line} {...args} line={line} />)}</div>, play: async () => {
  await waitFor(() => expect(document.querySelectorAll('.cm-line span').length).toBeGreaterThan(40), { timeout: 10_000 })
  await expect(new Set([...document.querySelectorAll('.cm-line span')].map((span) => getComputedStyle(span).color)).size).toBeGreaterThanOrEqual(5)
  for (const text of document.querySelectorAll('.cm-line, .cm-line span, .cm-lineNumbers .cm-gutterElement')) await expect(contrast(text), `${text.textContent} ${getComputedStyle(text).color}`).toBeGreaterThanOrEqual(4.5)
} }

/** A file name, a short name, and an extension each give the colours. An unknown one gives none. */
export const Languages: Story = { render: () => (
  <div className="flex flex-col gap-2">
    {[['python', 'def run(): # go'], ['src/main.rs', 'let a = 1; // go'], ['Dockerfile', 'FROM node # go'], ['yml', 'a: 1 # go'], ['SQL', 'select 1 -- go'], ['notes.unknown', 'plain // go']].map(([language, value]) => <CodeEditor key={language} label={language!} language={language!} value={value!} />)}
  </div>
), play: async ({ canvas }) => {
  for (const name of ['python', 'src/main.rs', 'Dockerfile', 'yml', 'SQL']) await waitFor(() => expect(canvas.getByRole('textbox', { name }).querySelector('.cm-line span'), name).not.toBeNull(), { timeout: 10_000 })
  await expect(canvas.getByRole('textbox', { name: 'notes.unknown' }).querySelector('.cm-line span')).toBeNull()
} }

/** An agent writes above and below the cursor. The cursor, the scroll, and the undo of the person stay. */
export const AgentWrites: Story = {
  args: { value: lines(60), language: undefined },
  render: (args) => <Shared {...args} agent={(text) => `new top\n${text.replace('line 2\n', 'line two\nanother\n').replace('line 59', 'line fifty-nine')}`} />,
  play: async () => {
    scroller().scrollTop = 360
    await waitFor(() => expect(shown()).toContain('line 24'))
    cursorAfter('line 24')
    await write('!!')
    await waitFor(() => expect(shown()).toContain('line 24!!'))
    const before = lineOf('line 24!!').getBoundingClientRect().top
    change.mockClear()
    await userEvent.click(button('Agent writes'))
    await waitFor(() => expect(document.querySelector('.cm-lineNumbers')!.textContent).toContain('26'))
    await expect(Math.abs(lineOf('line 24!!').getBoundingClientRect().top - before)).toBeLessThanOrEqual(1)
    await expect(change).not.toHaveBeenCalled()
    await write('?')
    await waitFor(() => expect(shown()).toContain('line 24!!?'))
    // The undo takes back the text of the person, and not the text of the agent.
    await undo()
    await undo()
    await waitFor(() => expect(shown()).toContain('line 24'))
    const text = change.mock.lastCall![0] as string
    await expect(text.startsWith('new top\nline 1\nline two\nanother\n')).toBe(true)
    await expect(text).toContain('line fifty-nine')
  },
}

/** After a press on a line far down, that line stays under the pointer when an agent adds lines at the top. */
export const AgentAddsAbove: Story = {
  args: { value: lines(300), language: undefined },
  render: (args) => <Shared {...args} agent={(text) => `1\n2\n3\n4\n5\n${text}`} />,
  play: async () => {
    scroller().scrollTop = 1800
    await waitFor(() => expect(shown()).toContain('line 104'))
    pressLine('line 104')
    await expect(box()).toHaveFocus()
    await new Promise((resolve) => { setTimeout(resolve, 200) })
    const before = lineOf('line 104').getBoundingClientRect().top
    await userEvent.click(button('Agent writes'))
    await new Promise((resolve) => { setTimeout(resolve, 200) })
    await expect(Math.abs(lineOf('line 104').getBoundingClientRect().top - before)).toBeLessThanOrEqual(1)
  },
}

/** An agent fills an empty file while the cursor is in it. The file shows from its top. */
export const AgentFillsAnEmptyFile: Story = {
  args: { value: '', language: undefined },
  render: (args) => <Shared {...args} agent={() => lines(60)} />,
  play: async () => {
    box().focus()
    await userEvent.click(button('Agent writes'))
    await waitFor(() => expect(shown()).toContain('line 1'))
    await new Promise((resolve) => { setTimeout(resolve, 200) })
    await expect(scroller().scrollTop).toBe(0)
  },
}

/** An agent gives a name a new one in the whole file, and adds lines at the top, while a person types in one line. */
export const AgentRenames: Story = {
  args: { value: Array.from({ length: 80 }, (_, index) => index === 8 ? 'const mine = ' : `const value${String(index)} = state.items[${String(index)}] + state.more`).join('\n'), language: undefined },
  render: (args) => <Shared {...args} agent={(text) => `// one\n// two\n// three\n${text.replaceAll('state', 'model')}`} />,
  play: async () => {
    cursorAfter('const mine = ')
    await write('hel')
    const before = lineOf('const mine = hel').getBoundingClientRect().top
    await userEvent.click(button('Agent writes'))
    await waitFor(() => expect(shown()).toContain('const value9 = model.items[9] + model.more'))
    // The line of the person stays on the screen, also from the top of the file.
    await waitFor(() => expect(Math.abs(lineOf('const mine = hel').getBoundingClientRect().top - before)).toBeLessThanOrEqual(1))
    await write('lo')
    await waitFor(() => expect(shown()).toContain('const mine = hello'))
    await undo()
    await waitFor(() => expect(shown()).toContain('const mine = '))
    await expect(change.mock.lastCall![0]).not.toContain('state')
  },
}

/** The page keeps its own text, so the editor shows that text again. */
export const RefusesAChange: Story = { play: async () => {
  await coloured()
  cursorAfter('8000')
  await write('1')
  await waitFor(() => expect(change).toHaveBeenCalledWith(SOURCE.replace('8000', '80001')))
  await waitFor(() => expect(lineOf('const GOAL = 8000')).toBeInTheDocument())
  await expect(change).toHaveBeenCalledTimes(1)
} }

/** The line shows when the text is there, and again for each new number. */
export const ShownLine: Story = {
  args: { readOnly: true, language: undefined },
  render: function Render(args) {
    const [text, setText] = useState('')
    const [line, setLine] = useState(40)
    return (
      <div className="flex flex-col items-start gap-2">
        <CodeEditor {...args} className="h-48 w-full" value={text} line={line} />
        <div className="flex gap-2"><Button size="sm" onClick={() => { setText(lines(80)) }}>Load</Button><Button size="sm" onClick={() => { setLine(70) }}>Line 70</Button><Button size="sm" onClick={() => { setText(lines(81)) }}>Add</Button></div>
      </div>
    )
  },
  play: async () => {
    await expect(marked()).toBeNull()
    const inView = (text: string) => waitFor(async () => {
      await expect(marked()).toHaveTextContent(text)
      const [line, view] = [marked()!.getBoundingClientRect(), scroller().getBoundingClientRect()]
      await expect(line.top).toBeGreaterThanOrEqual(view.top)
      await expect(line.bottom).toBeLessThanOrEqual(view.bottom)
    })
    await userEvent.click(button('Load'))
    await inView('line 40')
    await userEvent.click(button('Line 70'))
    await inView('line 70')
    // A person scrolls away. A new text does not bring the line back.
    scroller().scrollTop = 0
    await waitFor(() => expect(shown()).toContain('line 1'))
    await userEvent.click(button('Add'))
    await new Promise((resolve) => { setTimeout(resolve, 100) })
    await expect(scroller().scrollTop).toBe(0)
  },
}

/** Tab indents as the text does already. After Escape, and in a text that nobody can change, Tab goes to the next control. */
export const TabKey: Story = {
  args: { value: 'def run():\n    go()\nstop()', language: 'python' },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    const [readOnly, setReadOnly] = useState(false)
    return <><CodeEditor {...args} value={value} onValueChange={setValue} readOnly={readOnly} /><Button size="sm" className="mt-2" onClick={() => { setReadOnly(true) }}>Lock</Button></>
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('textbox')).toHaveAccessibleDescription(/Escape and then Tab/u)
    cursorAfter('stop()')
    await waitFor(() => expect(leaves('Tab', 9)).toBe(false))
    await waitFor(() => expect(shown()).toEqual(['def run():', '    go()', '    stop()']))
    leaves('Escape', 27)
    await expect(leaves('Tab', 9)).toBe(true)
    await userEvent.click(button('Lock'))
    await expect(leaves('Tab', 9)).toBe(true)
    await expect(shown()).toEqual(['def run():', '    go()', '    stop()'])
    await expect(canvas.getByRole('textbox')).not.toHaveAccessibleDescription()
  },
}

export const Wrap: Story = { args: { wrap: true, readOnly: true, value: `${'A long line that wraps. '.repeat(12)}\n${'x'.repeat(300)}` }, play: async () => {
  await expect(scroller().scrollWidth).toBe(scroller().clientWidth)
} }
export const LongLine: Story = { args: { readOnly: true, value: `${'A long line that does not wrap. '.repeat(12)}\nshort` }, play: async () => {
  await expect(scroller().scrollWidth).toBeGreaterThan(scroller().clientWidth)
} }
/** In a parent with no height it shows each line, also when there is none. */
export const NoHeight: Story = { args: { className: '' }, render: (args) => <div className="flex flex-col gap-2"><CodeEditor {...args} /><CodeEditor {...args} value="" /></div>, play: async () => {
  await expect(scroller().scrollHeight).toBe(scroller().clientHeight)
} }

/** The text of a Windows file keeps its line ends, and does not go out until a person changes it. */
export const WindowsLineEnds: Story = { args: { value: 'one\r\ntwo\r\nthree', language: undefined }, play: async () => {
  await expect(shown()).toEqual(['one', 'two', 'three'])
  cursorAfter('two')
  await write('!')
  await waitFor(() => expect(change.mock.calls).toEqual([['one\r\ntwo!\r\nthree']]))
} }
