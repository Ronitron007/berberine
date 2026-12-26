import { useEffect, useId, useRef, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { ConfirmButton } from '../ui/confirm-button.tsx'
import { Textarea } from '../ui/textarea.tsx'
import { TimeText } from '../ui/time-text.tsx'

export interface AgentMemory {
  id: string
  text: string
  by: string
  at: number
}

export type MemoryChange =
  | { op: 'add', text: string }
  | { op: 'edit', id: string, text: string }
  | { op: 'remove', id: string }

export interface AgentMemoriesProps {
  items?: readonly AgentMemory[]
  unreadable?: boolean
  max: number
  textMax: number
  locked?: string | undefined
  onChange: (change: MemoryChange) => Promise<string | undefined>
}

const EXAMPLE = 'Use this when I ask how a machine works.'

const EDIT = '[data-brne=memory-edit]'
const ADD = '[data-brne=memory-add]'
const LAST = `li:last-child ${EDIT}`

interface Editing {
  start: AgentMemory
  index: number
}

function rowsOf(items: readonly AgentMemory[], editing: readonly Editing[]): { item: AgentMemory, start: AgentMemory | undefined, gone: boolean }[] {
  const rows = items.map((item) => ({ item, start: editing.find(({ start }) => start.id === item.id)?.start, gone: false }))
  for (const { start, index } of editing) {
    if (!items.some((item) => item.id === start.id)) rows.splice(index, 0, { item: start, start, gone: true })
  }
  return rows
}

const author = (by: string): string => by === 'you' ? 'You' : by

function MemoryEditor({ label, name, first, textMax, blocked, notice, isSaved, onSave, onClose }: {
  label: string
  name: string
  first: string
  textMax: number
  blocked: string | undefined
  notice?: string | undefined
  isSaved: (text: string) => boolean
  onSave: (text: string) => Promise<string | undefined>
  onClose: () => void
}) {
  const [text, setText] = useState(first)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string, seen: string } | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const field = box.current?.querySelector('textarea')
    field?.focus()
    field?.setSelectionRange(field.value.length, field.value.length)
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const wanted = text.trim()
  const over = wanted.length - textMax
  const saved = isSaved(wanted)
  const status = !saved ? notice : wanted === first ? undefined : 'This line is saved already.'
  const refusal = saved ? undefined : blocked
  const seen = `${status ?? ''}${refusal ?? ''}`
  const canSave = !busy && refusal === undefined && wanted !== '' && over <= 0
  async function save(): Promise<void> {
    if (!canSave) return
    if (saved) { onClose(); return }
    setBusy(true)
    setError(undefined)
    const problem = await onSave(wanted)
    if (problem === undefined) { onClose(); return }
    setBusy(false)
    setError({ text: problem, seen })
    if (document.activeElement === document.body) box.current?.querySelector('textarea')?.focus()
  }
  return (
    <div ref={box} className="flex min-w-0 flex-col gap-1.5" data-brne="memory-editor">
      <Textarea label={label} hideLabel value={text} onValueChange={(next) => { setText(next); setError(undefined) }} onSubmit={() => { void save() }}
        placeholder={EXAMPLE} rows={2} readOnly={busy} error={over > 0 ? `Too long by ${String(over)}. The most is ${String(textMax)} characters.` : undefined} />
      {status === undefined ? null : <p className="m-0 text-xs text-foreground wrap-anywhere" role="status" data-brne="memory-notice">{status}</p>}
      {refusal === undefined ? null : <p className="m-0 text-xs text-foreground" role="status" data-brne="memory-blocked">{refusal}</p>}
      <div className="flex items-center gap-2">
        <span className="mr-auto text-[11px] text-muted-foreground tabular-nums" data-brne="memory-count">{wanted.length} of {textMax} characters</span>
        <Button variant="outline" size="xs" onClick={onClose} disabled={busy} data-brne="memory-cancel">Cancel</Button>
        <Button size="xs" onClick={() => { void save() }} disabled={!canSave} aria-label={`Save ${name}`} data-brne="memory-save">{busy ? 'Saving…' : 'Save'}</Button>
      </div>
      <Problem text={error?.seen === seen ? error.text : undefined} />
    </div>
  )
}

function Problem({ text }: { text: string | undefined }) {
  return text === undefined ? null : <p className="m-0 text-xs text-destructive-text" role="alert" data-brne="memory-error">{text}</p>
}

function MemoryRow({ memory, locked, onEdit, onDelete }: { memory: AgentMemory, locked: boolean, onEdit: () => void, onDelete: () => Promise<string | undefined> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  async function remove(): Promise<void> {
    if (busy) return
    setBusy(true)
    setError(undefined)
    setError(await onDelete())
    setBusy(false)
  }
  return (
    <>
      <p className="m-0 text-[13px] leading-[18px] text-foreground wrap-anywhere" data-brne="memory-text">{memory.text}</p>
      <div className="flex items-center gap-0.5 text-muted-foreground">
        <span className="mr-auto min-w-0 truncate text-[11px]" data-brne="memory-author">{author(memory.by)} · <TimeText value={memory.at} /></span>
        {locked ? null : (
          <>
            <Button variant="ghost" size="icon-sm" onClick={onEdit} disabled={busy} aria-label={`Change: ${memory.text}`} title="Change" data-brne="memory-edit"><Pencil className="size-3.5" /></Button>
            <ConfirmButton label="Delete" subject={memory.text} hideLabel icon={<Trash2 className="size-3.5" />} variant="ghost" onConfirm={() => { void remove() }} />
          </>
        )}
      </div>
      <Problem text={error} />
    </>
  )
}

export function AgentMemories({ items = [], unreadable = false, max, textMax, locked, onChange }: AgentMemoriesProps) {
  const [editing, setEditing] = useState<readonly Editing[]>([])
  const [adding, setAdding] = useState(false)
  const section = useRef<HTMLElement>(null)
  const title = useId()
  const full = items.length >= max
  const fullText = `All ${String(max)} are in use. Change or delete one to add another.`
  const blocked = locked ?? (full ? fullText : undefined)

  const nextFocus = useRef<{ targets: readonly string[], without?: string } | undefined>(undefined)

  useEffect(() => {
    const next = nextFocus.current
    if (next === undefined || items.some(({ id }) => id === next.without)) return
    nextFocus.current = undefined
    if (document.activeElement !== document.body) return
    for (const target of next.targets) {
      const control = section.current?.querySelector<HTMLElement>(target)
      if (control != null) { control.focus(); return }
    }
  })

  function closeEditor(id: string): void {
    setEditing((before) => before.filter(({ start }) => start.id !== id))
    nextFocus.current = { targets: [`[data-id="${id}"] ${EDIT}`, ADD, LAST] }
  }
  function remove(id: string, index: number): Promise<string | undefined> {
    nextFocus.current = { targets: [`li:nth-child(${String(index + 1)}) ${EDIT}`, LAST, ADD], without: id }
    return onChange({ op: 'remove', id })
  }
  const isListed = (text: string): boolean => items.some((item) => item.text === text)
  function noticeOf(item: AgentMemory, start: AgentMemory, gone: boolean): string | undefined {
    if (unreadable) return 'Save starts a new list with this line.'
    if (gone) return 'This one was deleted while you typed. Save adds it again.'
    return item.text === start.text ? undefined : `${author(item.by)} changed this one while you typed: “${item.text}” Save puts your text in its place.`
  }

  return (
    <section ref={section} className="flex min-w-0 flex-col gap-2" aria-labelledby={title} data-brne="agent-memories">
      <header className="flex flex-col gap-0.5">
        <span className="flex items-baseline justify-between gap-2">
          <h3 id={title} className="m-0 text-[13px] leading-[18px] font-medium text-foreground">When agents use this</h3>
          {items.length === 0 ? null : <span className="text-[11px] text-muted-foreground tabular-nums" data-brne="memory-total">{items.length} of {max}</span>}
        </span>
        <p className="m-0 text-xs text-muted-foreground">Say when you want your agents to use this widget. An agent picks up a change the next time it uses berberine.</p>
      </header>
      {unreadable ? <p className="m-0 text-xs text-foreground" role="status" data-brne="memory-unreadable">berberine cannot read what was saved here.{blocked === undefined ? ' You can start a new list.' : ''}</p> : null}
      {items.length === 0 && editing.length === 0 ? null : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rowsOf(items, editing).map(({ item, start, gone }, index) => (
            <li key={item.id} className="flex min-w-0 flex-col gap-0.5 border-t border-border py-1.5 first:border-t-0 first:pt-0" data-brne="memory" data-id={item.id}>
              {start === undefined ? (
                <MemoryRow memory={item} locked={locked !== undefined} onDelete={() => remove(item.id, index)}
                  onEdit={() => { setEditing((before) => [...before, { start: item, index: items.indexOf(item) }]) }} />
              ) : (
                <MemoryEditor label="Change when agents use this widget" name="this change" first={start.text} textMax={textMax} blocked={gone ? blocked : locked}
                  notice={noticeOf(item, start, gone)} isSaved={gone ? isListed : (text) => text === item.text} onSave={(text) => onChange(gone ? { op: 'add', text } : { op: 'edit', id: item.id, text })} onClose={() => { closeEditor(item.id) }} />
              )}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <MemoryEditor label="When should agents use this widget?" name="this" first="" textMax={textMax} blocked={blocked} isSaved={isListed}
          onSave={(text) => onChange({ op: 'add', text })} onClose={() => { setAdding(false); nextFocus.current = { targets: [ADD, LAST] } }} />
      ) : blocked === undefined ? (
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="outline" size="xs" onClick={() => { setAdding(true) }} aria-label="Add: when agents use this widget" data-brne="memory-add"><Plus />Add</Button>
          {items.length > 0 || unreadable ? null : <span className="text-xs text-muted-foreground" data-brne="memory-example">For example: “{EXAMPLE}”</span>}
        </div>
      ) : <p className="m-0 text-xs text-muted-foreground" data-brne="memory-blocked">{blocked}</p>}
    </section>
  )
}
