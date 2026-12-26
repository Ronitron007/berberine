import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Pencil } from 'lucide-react'
import { z } from 'zod'
import { useCall } from '@berberine/widget-kit'
import { Input } from '../ui/input.tsx'
import type { Widget } from './schema.ts'
import { useAnswerUntilRefresh } from './settings.tsx'

const NameAnswerSchema = z.object({ title: z.string(), codeTitle: z.string().optional() })
type Names = z.infer<typeof NameAnswerSchema>

const NOT_SAVED = 'The name was not saved. Try again.'

function NameField({ name, codeTitle, onSave, onReset, onEnd }: {
  name: string
  codeTitle: string | undefined
  onSave: (name: string) => Promise<string | undefined>
  onReset: () => Promise<string | undefined>
  onEnd: (byKey: boolean) => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState(name)
  const [error, setError] = useState<string | undefined>(undefined)
  const busy = useRef(false)
  useEffect(() => { field.current?.select() }, [])

  async function run(change: () => Promise<string | undefined>, byKey: boolean): Promise<void> {
    if (busy.current) return
    busy.current = true
    const problem = await change()
    busy.current = false
    setError(problem)
    if (problem === undefined) onEnd(byKey)
    else field.current?.focus()
  }
  function save(byKey: boolean): void {
    if (text.trim() === name) onEnd(byKey)
    else void run(() => onSave(text), byKey)
  }
  function onKeyDown(event: KeyboardEvent): void {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (!busy.current) onEnd(true)
    } else if (event.key === 'Enter' && event.target === field.current) {
      event.preventDefault()
      save(true)
    }
  }
  function onBlur(event: FocusEvent): void {
    const windowLeft = document.activeElement === event.target
    if (windowLeft || busy.current || event.currentTarget.contains(event.relatedTarget)) return
    if (text.trim() === '' || error !== undefined) onEnd(false)
    else save(false)
  }
  return (
    <span className="brnem-name-edit" onKeyDown={onKeyDown} onBlur={onBlur} data-brne="name-edit">
      <Input ref={field} autoFocus value={text} onChange={(event) => { setText(event.target.value); setError(undefined) }} aria-label={`New name of ${name}`}
        aria-invalid={error !== undefined} spellCheck={false} autoComplete="off" data-brne="name-field" />
      {error === undefined ? null : <span className="text-xs text-destructive-text" role="alert" data-brne="name-error">{error}</span>}
      {codeTitle === undefined ? null : (
        <button type="button" className="brnem-link brnem-name-reset" onClick={() => { void run(onReset, true) }} data-brne="name-reset">Back to “{codeTitle}”</button>
      )}
    </span>
  )
}

export function WidgetName({ widget, onChanged, children }: { widget: Widget, onChanged: () => void, children: ReactNode }) {
  const call = useCall()
  const [editing, setEditing] = useState(false)
  const [kept, keep] = useAnswerUntilRefresh<Names>(widget)
  const { title, codeTitle }: Names = kept ?? { title: widget.title ?? widget.slug, codeTitle: widget.codeTitle }
  const button = useRef<HTMLButtonElement>(null)
  const focusName = useRef(false)
  useEffect(() => {
    if (editing || !focusName.current) return
    focusName.current = false
    button.current?.focus()
  }, [editing])

  async function change(action: 'setName' | 'resetName', args: Record<string, unknown>): Promise<string | undefined> {
    const answer = await call(action, { slug: widget.slug, ...args })
    if (!answer.ok) return answer.code === 'bad-name' ? answer.message : NOT_SAVED
    const names = NameAnswerSchema.safeParse(answer.result)
    if (names.success) keep(names.data)
    onChanged()
    return undefined
  }
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      {editing ? (
        <NameField name={title} codeTitle={codeTitle} onSave={(name) => change('setName', { name })} onReset={() => change('resetName', {})}
          onEnd={(byKey) => { focusName.current = byKey; setEditing(false) }} />
      ) : (
        <h2 className="brnem-detail-title">
          <button ref={button} type="button" className="brnem-name" title="Rename" onClick={() => { setEditing(true) }} data-brne="name">
            {title}<Pencil aria-hidden="true" />
          </button>
        </h2>
      )}
      {editing && codeTitle !== undefined ? null : <span className="brnem-detail-sub">{children}</span>}
    </span>
  )
}
