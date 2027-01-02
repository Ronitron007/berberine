import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useCall } from '@berberine/widget-kit'
import type { Line } from './data.ts'
import { keepDraft, readDraft } from './drafts.ts'
import { Linked } from './linked.tsx'
import { clock } from './time.ts'

export function When({ at }: { at: number }) {
  const then = new Date(at)
  const isToday = then.toDateString() === new Date().toDateString()
  return <time className="stamp" dateTime={then.toISOString()}>{isToday ? clock(at) : `${then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock(at)}`}</time>
}

interface LinesProps { about: string, label: string, lines: Line[], open?: boolean, focus?: boolean, asked?: string | undefined }

function NewLine({ about, label, focus, asked }: Pick<LinesProps, 'about' | 'label' | 'asked'> & { focus: boolean }) {
  const call = useCall()
  const [draft, setDraft] = useState(() => readDraft(about))
  const [error, setError] = useState('')
  const busy = useRef(false)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (focus) box.current?.focus() }, [focus])
  useEffect(() => { keepDraft(about, draft) }, [about, draft])

  const add = async () => {
    if (draft.trim() === '' || busy.current) return
    busy.current = true
    const reply = await (asked === undefined ? call('comment', { text: draft, about }) : call('reply', { name: asked, text: draft }))
    busy.current = false
    setError(reply.ok ? '' : reply.message)
    if (reply.ok) setDraft('')
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation()
    if (event.key === 'Escape') event.currentTarget.blur()
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    void add()
  }
  return (
    <>
      <textarea
        ref={box} rows={1} className={asked === undefined ? 'words' : 'words own-answer'} aria-label={label} value={draft}
        placeholder={asked === undefined ? 'Add a comment' : 'None of these? Write your own answer'}
        onClick={(event) => { event.stopPropagation() }}
        onChange={(event) => { setDraft(event.target.value); setError('') }}
        onKeyDown={onKeyDown}
      />
      {draft.trim() !== '' && error === '' && <small className="unsent">Not saved yet. Press Enter.</small>}
      {error !== '' && <p role="alert" className="bad">{error}</p>}
    </>
  )
}

export function Lines({ about, label, lines, open = false, focus = false, asked }: LinesProps) {
  if (!open && lines.length === 0) return null
  return (
    <div className="lines">
      {lines.map((line) => (
        <p key={line.at} className={line.by === 'user' ? '' : 'reply'}>
          <span>{line.by === 'morning' && <b>Morning </b>}<Linked text={line.text} /></span>
          <When at={line.at} />
        </p>
      ))}
      {open && <NewLine about={about} label={label} focus={focus} asked={asked} />}
    </div>
  )
}
