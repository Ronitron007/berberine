/**
 * The ask inbox: the shell's component set, plus Inbox. Inbox shows "Nothing needs you" when no question is open, and
 * otherwise the oldest open question with the input for its kind. The answer goes to the host with the mutation
 * `answer`; the live refresh of the page then shows the next question, or the idle line.
 */
import { defineComponent } from '@openuidev/react-lang'
import { useContext, useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { ToolsContext, type CallTool } from './tools.ts'

type Kind = 'confirm' | 'choice' | 'multi' | 'text' | 'longtext' | 'number' | 'date'

interface Question {
  id: string
  from: string
  kind: Kind
  prompt: string
  options?: string[]
  placeholder?: string
  min?: number
  max?: number
  step?: number
  session?: string
  status: string
}

interface Answer {
  open: Question[]
  recent: Question[]
  openCount: number
}

/** The text of a refused call, from the MCP-shaped answer of the tool provider. */
function refusal(answer: unknown): string | null {
  const a = answer as { isError?: boolean, content?: Array<{ text?: unknown }> } | null
  if (a?.isError !== true) return null
  const text = a.content?.find((c) => typeof c.text === 'string')?.text
  return typeof text === 'string' ? text : 'berberine refused that answer.'
}

function Idle({ recent }: { recent: Question[] }) {
  const last = recent[0]
  return (
    <div className="ask-idle" data-brne="ask-idle">
      <span className="ask-dot" aria-hidden="true" />
      <span>Nothing needs you</span>
      {last !== undefined ? <span className="ask-recent">· last: {last.from}</span> : null}
    </div>
  )
}

function Asking({ q, more, call }: { q: Question, more: number, call: CallTool | null }) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setText(q.kind === 'number' && q.min !== undefined ? String(q.min) : '')
    setPicked([])
    setSending(false)
    setError(null)
  }, [q.id, q.kind, q.min])

  const send = (value: unknown): void => {
    if (call === null) {
      setError('This window is not connected to berberine yet.')
      return
    }
    setSending(true)
    setError(null)
    call({ name: 'answer', arguments: { id: q.id, value } })
      .then((answer) => {
        const refused = refusal(answer)
        if (refused !== null) {
          setError(refused)
          setSending(false)
        }
        // On success the live refresh replaces this question; keep the controls off until it does.
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason))
        setSending(false)
      })
  }

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    if (q.kind === 'multi') send(picked)
    else if (q.kind === 'number') send(Number(text))
    else send(text)
  }

  const openChat = (): void => {
    if (call === null) {
      setError('This window is not connected to berberine yet.')
      return
    }
    setError(null)
    call({ name: 'open', arguments: { id: q.id } })
      .then((answer) => {
        const refused = refusal(answer)
        if (refused !== null) setError(refused)
      })
      .catch((reason: unknown) => { setError(reason instanceof Error ? reason.message : String(reason)) })
  }

  const onLongKey = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      if (text.trim() !== '') send(text)
    }
  }

  const options = q.options ?? []
  let body: ReactNode
  switch (q.kind) {
    case 'confirm':
      body = (
        <div className="ask-row">
          <button type="button" className="ask-btn ask-btn--primary" disabled={sending} onClick={() => { send(true) }}>Yes</button>
          <button type="button" className="ask-btn" disabled={sending} onClick={() => { send(false) }}>No</button>
        </div>
      )
      break
    case 'choice':
      body = (
        <div className="ask-row">
          {options.map((option, i) => (
            <button key={option} type="button" className={i === 0 ? 'ask-btn ask-btn--primary' : 'ask-btn'} disabled={sending} onClick={() => { send(option) }}>
              {option}
            </button>
          ))}
        </div>
      )
      break
    case 'multi':
      body = (
        <form onSubmit={submit} className="ask-checks">
          {options.map((option) => (
            <label key={option} className="ask-check">
              <input
                type="checkbox"
                checked={picked.includes(option)}
                disabled={sending}
                onChange={(event) => { setPicked((now) => (event.target.checked ? [...now, option] : now.filter((x) => x !== option))) }}
              />
              {option}
            </label>
          ))}
          <div className="ask-row"><button type="submit" className="ask-btn ask-btn--primary" disabled={sending || picked.length === 0}>Submit</button></div>
        </form>
      )
      break
    case 'longtext':
      body = (
        <form onSubmit={submit} className="ask-checks">
          <textarea className="ask-field" value={text} placeholder={q.placeholder ?? 'Type your answer'} disabled={sending} onKeyDown={onLongKey} onChange={(event) => { setText(event.target.value) }} />
          <div className="ask-row"><button type="submit" className="ask-btn ask-btn--primary" disabled={sending || text.trim() === ''}>Submit</button></div>
        </form>
      )
      break
    case 'number':
      body = (
        <form onSubmit={submit} className="ask-checks">
          {q.min !== undefined && q.max !== undefined ? (
            <input type="range" min={q.min} max={q.max} step={q.step ?? 1} value={text === '' ? q.min : Number(text)} disabled={sending} onChange={(event) => { setText(event.target.value) }} aria-label="Value" />
          ) : null}
          <div className="ask-row">
            <input className="ask-field" style={{ width: 120 }} type="number" min={q.min} max={q.max} step={q.step ?? 'any'} value={text} disabled={sending} onChange={(event) => { setText(event.target.value) }} aria-label="Number" />
            <button type="submit" className="ask-btn ask-btn--primary" disabled={sending || text.trim() === '' || !Number.isFinite(Number(text))}>Submit</button>
          </div>
        </form>
      )
      break
    case 'date':
      body = (
        <form onSubmit={submit} className="ask-row">
          <input className="ask-field" style={{ width: 170 }} type="date" value={text} disabled={sending} onChange={(event) => { setText(event.target.value) }} aria-label="Date" />
          <button type="submit" className="ask-btn ask-btn--primary" disabled={sending || text === ''}>Submit</button>
        </form>
      )
      break
    default:
      body = (
        <form onSubmit={submit} className="ask-row">
          <input className="ask-field" type="text" value={text} placeholder={q.placeholder ?? 'Type your answer'} disabled={sending} onChange={(event) => { setText(event.target.value) }} aria-label="Answer" />
          <button type="submit" className="ask-btn ask-btn--primary" disabled={sending || text.trim() === ''}>Submit</button>
        </form>
      )
  }

  return (
    <section className="ask-card" data-brne="ask-card" aria-live="polite" aria-label={`${q.from} asks`}>
      <div className="ask-head">
        <span className="ask-from">{q.from}</span>
        <span>asks</span>
        {q.session !== undefined ? (
          <button type="button" className="ask-link" data-brne="ask-open-chat" onClick={openChat} title="Open the chat that asks">Open chat ↗</button>
        ) : null}
        {more > 0 ? <span className="ask-more">+{String(more)} more</span> : null}
      </div>
      <p className="ask-prompt">{q.prompt}</p>
      {body}
      {error !== null ? <p className="ask-error" role="alert">{error}</p> : null}
    </section>
  )
}

const Inbox = defineComponent({
  name: 'Inbox',
  description: 'The ask inbox. answer: the answer of the query get.',
  props: z.object({ answer: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const answer = props.answer as Answer | null | undefined
    const open = Array.isArray(answer?.open) ? answer.open : []
    const recent = Array.isArray(answer?.recent) ? answer.recent : []
    const first = open[0]
    if (first === undefined) return <Idle recent={recent} />
    // The key remounts the card for each new question, so its pulse plays again.
    return <Asking key={first.id} q={first} more={open.length - 1} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Inbox, slots: ['Card.children'] }] },
})
