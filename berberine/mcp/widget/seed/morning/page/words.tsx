import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { hasLink, Linked } from './linked.tsx'
import { useLatest } from './use-latest.ts'

const SAVE_AFTER_MS = 900

function caretAt(event: MouseEvent, text: string): number {
  if (hasLink(text)) return text.length
  const range = document.caretRangeFromPoint(event.clientX, event.clientY)
  const isText = range !== null && event.currentTarget.contains(range.startContainer) && range.startContainer.nodeType === Node.TEXT_NODE
  return isText ? Math.min(range.startOffset, text.length) : text.length
}

interface WordsProps { text: string, label: string, className?: string, single?: boolean, save: (text: string) => Promise<string> }
type EditorProps = WordsProps & { caret: number, onClose: () => void }

function Editor({ text, label, className = '', single = false, save, caret, onClose }: EditorProps) {
  const [draft, setDraft] = useState(text)
  const [error, setError] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const first = useRef(caret)
  const saved = useRef(text)

  useEffect(() => {
    box.current?.focus()
    box.current?.setSelectionRange(first.current, first.current)
  }, [])

  const keep = async (value: string): Promise<boolean> => {
    if (value === saved.current || (single && value.trim() === '')) return true
    const failed = await save(value)
    setError(failed)
    if (failed === '') saved.current = value
    return failed === ''
  }
  const latest = useLatest(keep)
  useEffect(() => {
    if (draft.trim() === '') return
    const timer = setTimeout(() => { void latest.current(draft) }, SAVE_AFTER_MS)
    return () => { clearTimeout(timer) }
  }, [draft, latest])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation()
    if (event.key !== 'Escape' && !(event.key === 'Enter' && (single || event.metaKey || event.ctrlKey))) return
    event.preventDefault()
    event.currentTarget.blur()
  }
  return (
    <>
      <textarea
        ref={box} rows={1} aria-label={label} className={`words ${className}`} value={draft}
        onClick={(event) => { event.stopPropagation() }}
        onChange={(event) => { setDraft(single ? event.target.value.replace(/\n/g, ' ') : event.target.value) }}
        onKeyDown={onKeyDown}
        onBlur={() => { void keep(draft).then((isSaved) => { if (isSaved) onClose() }) }}
      />
      {error !== '' && <p role="alert" className="bad">{error}</p>}
    </>
  )
}

export function Words(props: WordsProps) {
  const { text, label, className = '' } = props
  const [caret, setCaret] = useState<number | null>(null)
  if (caret !== null) return <Editor {...props} caret={caret} onClose={() => { setCaret(null) }} />
  return (
    <div
      className={`words ${className}`} role="textbox" aria-label={label} tabIndex={0}
      onClick={(event) => { event.stopPropagation(); setCaret(caretAt(event, text)) }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        event.stopPropagation()
        setCaret(text.length)
      }}
    >
      <Linked text={text} />
    </div>
  )
}
