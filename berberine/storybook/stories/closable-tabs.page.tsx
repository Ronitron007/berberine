import { useLayoutEffect, useState } from 'react'
import { ClosableTabs, type ClosableTab, type ClosableTabsProps } from '@berberine/shell/ui/closable-tabs.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'

// The page and the pointer that the stories of ClosableTabs share.

export const file = (path: string): ClosableTab => ({ value: path, label: path.split('/').at(-1) ?? path, hint: path })
export const few = ['notes/plan.md', 'notes/ideas.md', 'todo.txt'].map(file)
export const many = ['src/main.ts', 'src/library.tsx', 'src/a-very-long-name-for-one-small-file.spec.ts', 'README.md', 'src/x.ts', 'package.json', 'src/tabs.tsx', 'docs/plan.md', 'docs/kit-components.md', 'src/z.css'].map(file)

/** The state of the page. A test changes it as an agent does, with no press of a person. */
export let page: { tabs: readonly ClosableTab[], set: (next: { tabs?: readonly ClosableTab[], open?: string | null, off?: boolean, gone?: boolean }) => void }

/** A page that keeps the open files in its state, as a widget does. */
export function Files({ start = few, open = start[0]?.value ?? null, ...props }: { start?: readonly ClosableTab[], open?: string | null } & Partial<ClosableTabsProps>) {
  const [state, setState] = useState({ tabs: start, open, off: false, gone: false })
  const [text, setText] = useState('The text of the file')
  const { tabs } = state
  const set: typeof page['set'] = (next) => { setState((now) => ({ ...now, ...next })) }
  useLayoutEffect(() => { page = { tabs, set } })
  return (
    <div className="flex flex-col gap-3">
      {state.gone ? null : (
        <ClosableTabs
          label="Open files"
          tabs={tabs}
          value={state.open}
          onValueChange={(value) => { set({ open: value }) }}
          onClose={(value, next) => { set({ tabs: tabs.filter((tab) => tab.value !== value), open: next }) }}
          onAdd={() => { const added = file(`untitled-${String(tabs.length + 1)}.md`); set({ tabs: [...tabs, added], open: added.value }) }}
          onRename={(value, label) => { set({ tabs: tabs.map((tab) => (tab.value === value ? { ...tab, label } : tab)) }) }}
          onMove={(value, index) => { set({ tabs: tabs.filter((tab) => tab.value !== value).toSpliced(index, 0, ...tabs.filter((tab) => tab.value === value)) }) }}
          disabled={state.off}
          {...props}
        />
      )}
      <Textarea label="Text" hideLabel value={text} onValueChange={setText} />
      <p className="text-xs text-muted-foreground" data-testid="open">{state.open ?? 'No file is open.'}</p>
    </div>
  )
}

export const bar = () => document.querySelector<HTMLElement>('[data-brne=closable-tabs-list]')!
export const items = () => [...document.querySelectorAll<HTMLElement>('[data-brne=closable-tab]')]
export const item = (name: string) => items().find((one) => one.querySelector('[role=tab]')?.textContent === name)!
export const tab = (name: string) => item(name).querySelector<HTMLElement>('[role=tab]')!
export const cross = (name: string) => item(name).querySelector<HTMLElement>('[data-brne=closable-tab-close]')!
export const names = () => items().map((one) => one.querySelector('[role=tab]')?.textContent ?? '(a field)')
export const opened = () => document.querySelector('[data-testid=open]')?.textContent
export const field = () => document.querySelector<HTMLInputElement>('[data-brne=closable-tab-name]')
export const mark = () => document.querySelector<HTMLElement>('[data-brne=closable-tabs-mark]')
export const left = (one: Element) => one.getBoundingClientRect().left
export const frames = async (count = 3) => { for (let frame = 0; frame < count; frame += 1) await new Promise((done) => { requestAnimationFrame(done) }) }
/** The whole tab shows in the bar, with room for its focus mark of 5 points. */
export const shows = (name: string) => left(tab(name)) >= left(bar()) + 5 && tab(name).getBoundingClientRect().right <= bar().getBoundingClientRect().right - 5

/** A press on a tab, and its moves. `userEvent` gives no pointer that moves with a pressed button. */
export async function grab(name: string) {
  const box = tab(name).getBoundingClientRect()
  const at = { x: box.left + 12, y: box.top + 10 }
  const send = (target: EventTarget, type: string, buttons: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons, clientX: at.x, clientY: at.y }))
  send(tab(name), 'pointerdown', 1)
  const to = async (x: number, y = 0) => { at.x += x; at.y += y; send(document, 'pointermove', 1); await frames() }
  return { to, drop: async () => { send(document, 'pointerup', 0); await frames() } }
}
