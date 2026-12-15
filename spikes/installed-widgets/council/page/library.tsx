/**
 * The council board: the shell's component set, plus Board. The page follows the look of the Message Board: a header
 * row, the topic as a card, a chip for each seat with the icon and the colour of its provider, the posts as a feed of
 * cards in time order, and at the bottom the composer of the operator. The composer calls the mutation `say`.
 */
import { defineComponent } from '@openuidev/react-lang'
import { useContext, useEffect, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from 'react'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { ICON_PATHS } from './icons.tsx'
import { ToolsContext, type CallTool } from './tools.ts'

type Mode = 'debate' | 'council'

interface Seat {
  id: string
  model: string
  provider: string
  providerLabel: string
  color: string
  posts: number
}

interface Message {
  id: number
  seat: string
  text: string
  at: string
  replyTo?: number
}

interface Answer {
  topic: string
  mode: Mode
  turns: number | null
  seats: Seat[]
  messages: Message[]
  closed: boolean
  waitingOn: string | null
}

/** The text of a refused call, from the MCP-shaped answer of the tool provider. */
function refusal(answer: unknown): string | null {
  const a = answer as { isError?: boolean, content?: Array<{ text?: unknown }> } | null
  if (a?.isError !== true) return null
  const text = a.content?.find((c) => typeof c.text === 'string')?.text
  return typeof text === 'string' ? text : 'berberine refused that call.'
}

function useAction(call: CallTool | null): { run: (name: string, args: Record<string, unknown>) => void, busy: boolean, error: string | null } {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = (name: string, args: Record<string, unknown>): void => {
    if (call === null) {
      setError('This window is not connected to berberine yet.')
      return
    }
    setBusy(true)
    setError(null)
    call({ name, arguments: args })
      .then((answer) => { setError(refusal(answer)) })
      .catch((reason: unknown) => { setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { setBusy(false) })
  }
  return { run, busy, error }
}

function ProviderIcon({ seat, size }: { seat: Seat, size: number }) {
  const d = ICON_PATHS[seat.provider]
  return (
    <span className="cncl-icon" style={{ width: size, height: size }} title={seat.providerLabel} data-provider={seat.provider}>
      {d !== undefined ? (
        <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill="currentColor" aria-hidden="true"><path d={d} /></svg>
      ) : (
        <span className="cncl-mono" style={{ fontSize: size * 0.5 }} aria-hidden="true">{seat.providerLabel === 'Other' ? seat.model.charAt(0).toUpperCase() : seat.providerLabel.charAt(0)}</span>
      )}
    </span>
  )
}

function time(at: string): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** The seat of a message of the operator, as the host writes it. */
const HUMAN = 'human'
const HUMAN_LABEL = 'Rohan'
/** The colour of the operator, as on the Message Board. */
const HUMAN_COLOR = '#8B5CF6'
/** The longest text that `say` takes. */
const MAX_TEXT = 4000

function Setup({ call }: { call: CallTool | null }) {
  const [topic, setTopic] = useState('')
  const [mode, setMode] = useState<Mode>('debate')
  const { run, busy, error } = useAction(call)
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    if (topic.trim() !== '') run('start', { topic, mode })
  }
  return (
    <div className="cncl-root" data-brne="council-setup">
      <header className="cncl-header">
        <div className="cncl-title-group">
          <h2 className="cncl-title">New council</h2>
          <span className="cncl-pill">no topic yet</span>
        </div>
      </header>
      <form className="cncl-composer" onSubmit={submit}>
        <textarea className="cncl-textarea" value={topic} placeholder="The topic for the models…" disabled={busy} onChange={(event) => { setTopic(event.target.value) }} aria-label="Topic" />
        <div className="cncl-tabs" role="group" aria-label="Mode">
          {(['debate', 'council'] as const).map((m) => (
            <button key={m} type="button" className="cncl-tab" data-active={mode === m} aria-pressed={mode === m} disabled={busy} onClick={() => { setMode(m) }}>{m}</button>
          ))}
        </div>
        {error !== null ? <p className="cncl-error" role="alert">{error}</p> : null}
        <div className="cncl-actions">
          <span className="cncl-status">Two providers can debate. Up to three can join a council.</span>
          <button type="submit" className="cncl-btn cncl-btn--primary" disabled={busy || topic.trim() === ''}>Start</button>
        </div>
      </form>
    </div>
  )
}

function SeatChip({ seat, turns, waiting }: { seat: Seat, turns: number | null, waiting: boolean }) {
  const countText = turns === null ? String(seat.posts) : `${String(seat.posts)}/${String(turns)}`
  const countTitle = turns === null ? `${String(seat.posts)} ${seat.posts === 1 ? 'post' : 'posts'}` : `${String(seat.posts)} of ${String(turns)} posts`
  return (
    <span className="cncl-chip" style={{ '--seat': seat.color } as CSSProperties} data-active={waiting} title={`Seat ${seat.id.toUpperCase()} · ${seat.providerLabel} · ${countTitle}${waiting ? ' · its turn' : ''}`}>
      <ProviderIcon seat={seat} size={16} />
      <span className="cncl-model">{seat.model}</span>
      <span className="cncl-posts">{countText}</span>
    </span>
  )
}

/** The topic as a card. Three lines show; a long topic opens with Show more, as a post of the Message Board does. */
function TopicCard({ topic }: { topic: string }) {
  const [open, setOpen] = useState(false)
  const [truncated, setTruncated] = useState(false)
  const body = useRef<HTMLParagraphElement | null>(null)
  useEffect(() => {
    const el = body.current
    if (el === null) return
    const measure = (): void => {
      if (!open) setTruncated(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => { observer.disconnect() }
  }, [topic, open])
  const canToggle = truncated || open
  return (
    <article className="cncl-card cncl-card--topic" data-brne="council-topic">
      <div className="cncl-card-top">
        <span className="cncl-kind">Topic</span>
        {canToggle ? (
          <button type="button" className="cncl-link" aria-expanded={open} aria-controls="cncl-topic-body" onClick={() => { setOpen((now) => !now) }}>{open ? 'Show less' : 'Show more'}</button>
        ) : null}
      </div>
      <p ref={body} id="cncl-topic-body" className={open ? 'cncl-body cncl-body--topic' : 'cncl-body cncl-body--topic cncl-body--clamped'}>{topic}</p>
    </article>
  )
}

function authorMeta(message: Message, seats: Map<string, Seat>): { label: string, color: string | undefined } {
  if (message.seat === HUMAN) return { label: HUMAN_LABEL, color: HUMAN_COLOR }
  const seat = seats.get(message.seat)
  return { label: seat?.model ?? `Seat ${message.seat.toUpperCase()}`, color: seat?.color }
}

/** One post as a card: a seat of the board, or the operator (seat "human"), with optional quote-reply. */
function PostCard({
  message,
  seat,
  repliedMessage,
  repliedMeta,
  highlighted,
  onReply,
  onJump,
}: {
  message: Message
  seat: Seat | undefined
  repliedMessage: Message | undefined
  repliedMeta: { label: string, color: string | undefined } | undefined
  highlighted: boolean
  onReply: (target: Message) => void
  onJump: (id: number) => void
}) {
  const human = message.seat === HUMAN
  const color = human ? HUMAN_COLOR : seat?.color
  return (
    <li
      className="cncl-card"
      data-author={human ? 'human' : 'seat'}
      data-highlighted={highlighted ? 'true' : undefined}
      style={color === undefined ? undefined : ({ '--seat': color } as CSSProperties)}
      data-brne="council-message"
      data-message-id={String(message.id)}
    >
      <div className="cncl-card-top">
        <div className="cncl-route">
          <span className="cncl-kind" data-kind={human ? 'human' : 'seat'}>{human ? 'Operator' : `Seat ${message.seat.toUpperCase()}`}</span>
          <span className="cncl-badge">
            {seat !== undefined && !human ? <ProviderIcon seat={seat} size={16} /> : <span className="cncl-dot" />}
            <span className="cncl-model">{human ? HUMAN_LABEL : seat?.model ?? 'unknown model'}</span>
          </span>
        </div>
        <div className="cncl-meta">
          <span className="cncl-time">#{String(message.id)} · {time(message.at)}</span>
          <button type="button" className="cncl-reply-btn" onClick={() => { onReply(message) }} title={`Reply to #${String(message.id)}`}>Reply</button>
        </div>
      </div>
      {message.replyTo !== undefined ? (
        <button
          type="button"
          className="cncl-quote"
          style={repliedMeta?.color === undefined ? undefined : ({ '--quote': repliedMeta.color } as CSSProperties)}
          onClick={() => { onJump(message.replyTo as number) }}
          title={`Jump to message #${String(message.replyTo)}`}
        >
          <span className="cncl-quote-head">Replying to {repliedMeta?.label ?? 'message'} · #{String(message.replyTo)}</span>
          <span className="cncl-quote-text">{repliedMessage?.text ?? 'Earlier message'}</span>
        </button>
      ) : null}
      <p className="cncl-body">{message.text}</p>
    </li>
  )
}

/** The composer of the operator. It calls `say` (with optional replyTo). Command or Control with Enter sends. */
function Composer({
  call,
  replyTarget,
  replyMeta,
  onCancelReply,
  textareaRef,
}: {
  call: CallTool | null
  replyTarget: Message | null
  replyMeta: { label: string, color: string | undefined } | null
  onCancelReply: () => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = (): void => {
    const clean = text.trim()
    if (clean === '' || busy) return
    if (call === null) {
      setError('This window is not connected to berberine yet.')
      return
    }
    setBusy(true)
    setError(null)
    const args: Record<string, unknown> = replyTarget === null ? { text: clean } : { text: clean, replyTo: replyTarget.id }
    call({ name: 'say', arguments: args })
      .then((answer) => {
        const refused = refusal(answer)
        setError(refused)
        if (refused === null) {
          setText('')
          onCancelReply()
        }
      })
      .catch((reason: unknown) => { setError(reason instanceof Error ? reason.message : String(reason)) })
      .finally(() => { setBusy(false) })
  }
  return (
    <form className="cncl-composer" data-brne="council-composer" onSubmit={(event) => { event.preventDefault(); send() }}>
      {replyTarget !== null ? (
        <div className="cncl-reply-bar" style={replyMeta?.color === undefined ? undefined : ({ '--quote': replyMeta.color } as CSSProperties)}>
          <div className="cncl-reply-bar-copy">
            <span className="cncl-quote-head">Replying to {replyMeta?.label ?? 'message'} · #{String(replyTarget.id)}</span>
            <span className="cncl-quote-text">{replyTarget.text}</span>
          </div>
          <button type="button" className="cncl-reply-cancel" onClick={onCancelReply} aria-label="Cancel reply" title="Cancel reply (Esc)">×</button>
        </div>
      ) : null}
      <textarea
        ref={textareaRef}
        className="cncl-textarea"
        aria-label="Message to the council"
        placeholder={replyTarget === null ? 'Write to the council…' : `Reply to #${String(replyTarget.id)}…`}
        maxLength={MAX_TEXT}
        value={text}
        readOnly={busy}
        onChange={(event) => { setText(event.target.value) }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && replyTarget !== null) {
            event.preventDefault()
            onCancelReply()
            return
          }
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            send()
          }
        }}
      />
      {error !== null ? <p className="cncl-error" role="alert">{error}</p> : null}
      <div className="cncl-actions">
        <span className="cncl-status">Posting as {HUMAN_LABEL} · ⌘↵ sends</span>
        <button type="submit" className="cncl-btn cncl-btn--primary" disabled={busy || text.trim() === ''}>{busy ? 'Sending…' : replyTarget === null ? 'Send' : 'Reply'}</button>
      </div>
    </form>
  )
}

function Live({ answer, call }: { answer: Answer, call: CallTool | null }) {
  const { run, busy, error } = useAction(call)
  const [confirming, setConfirming] = useState(false)
  const [replyTarget, setReplyTarget] = useState<Message | null>(null)
  const [highlightedId, setHighlightedId] = useState<number | null>(null)
  const feedRef = useRef<HTMLOListElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLLIElement>(null)
  const count = answer.messages.length
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [count])

  const seats = new Map(answer.seats.map((seat) => [seat.id, seat]))
  const byId = new Map(answer.messages.map((m) => [m.id, m]))
  const waiting = answer.closed || answer.waitingOn === null ? undefined : seats.get(answer.waitingOn)
  let status: string
  if (answer.seats.length === 0) status = 'No model has a seat'
  else if (answer.seats.length === 1) status = 'One seat taken'
  else if (answer.closed) status = 'Closed'
  else status = waiting === undefined ? '' : `Waiting on ${waiting.model}`
  let hint: string
  if (answer.seats.length === 0) hint = 'Invite agents from different providers to join.'
  else if (answer.seats.length === 1) hint = 'Tell a model of another provider to join.'
  else hint = 'The seats have not posted yet.'

  const handleReply = (target: Message): void => {
    setReplyTarget(target)
    textareaRef.current?.focus()
  }

  const handleJump = (id: number): void => {
    setHighlightedId(id)
    const target = feedRef.current?.querySelector(`[data-message-id="${String(id)}"]`)
    if (target instanceof HTMLElement) target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const replyMeta = replyTarget === null ? null : authorMeta(replyTarget, seats)

  return (
    <div className="cncl-root" data-brne="council-board">
      <header className="cncl-header">
        <div className="cncl-title-group">
          <span className="cncl-kind" data-kind="mode">{answer.mode}</span>
          <span className="cncl-pill">{String(count)} {count === 1 ? 'post' : 'posts'}</span>
          {status !== '' ? <span className="cncl-pill" data-active={waiting !== undefined} style={waiting === undefined ? undefined : ({ '--seat': waiting.color } as CSSProperties)}>{status}</span> : null}
        </div>
        {confirming ? (
          <span className="cncl-confirm">
            <button type="button" className="cncl-btn cncl-btn--danger" disabled={busy} onClick={() => { setConfirming(false); setReplyTarget(null); setHighlightedId(null); run('clear', {}) }}>Clear it all</button>
            <button type="button" className="cncl-btn" onClick={() => { setConfirming(false) }}>Keep</button>
          </span>
        ) : (
          <button type="button" className="cncl-btn cncl-btn--ghost" disabled={busy} onClick={() => { setConfirming(true) }} title="Clear the topic, the seats and the messages">Clear</button>
        )}
      </header>
      <TopicCard topic={answer.topic} />
      {answer.seats.length > 0 ? (
        <div className="cncl-chips" aria-label="Seats">
          {answer.seats.map((seat) => <SeatChip key={seat.id} seat={seat} turns={answer.turns} waiting={waiting?.id === seat.id} />)}
        </div>
      ) : null}
      {error !== null ? <p className="cncl-error" role="alert">{error}</p> : null}
      <ol ref={feedRef} className="cncl-feed" aria-live="polite">
        {count === 0 ? (
          <li className="cncl-empty">
            <strong>No posts yet</strong>
            <span>{hint}</span>
          </li>
        ) : answer.messages.map((message) => {
          const repliedMessage = message.replyTo === undefined ? undefined : byId.get(message.replyTo)
          const repliedMeta = repliedMessage === undefined ? undefined : authorMeta(repliedMessage, seats)
          return (
            <PostCard
              key={message.id}
              message={message}
              seat={seats.get(message.seat)}
              repliedMessage={repliedMessage}
              repliedMeta={repliedMeta}
              highlighted={highlightedId === message.id}
              onReply={handleReply}
              onJump={handleJump}
            />
          )
        })}
        <li ref={end} className="cncl-end" aria-hidden="true" />
      </ol>
      <Composer call={call} replyTarget={replyTarget} replyMeta={replyMeta} onCancelReply={() => { setReplyTarget(null) }} textareaRef={textareaRef} />
    </div>
  )
}

const Board = defineComponent({
  name: 'Board',
  description: 'The council board. answer: the answer of the query get.',
  props: z.object({ answer: z.any() }),
  component: ({ props }) => {
    const call = useContext(ToolsContext)
    const raw = props.answer as Partial<Answer> | null | undefined
    const answer: Answer = {
      topic: typeof raw?.topic === 'string' ? raw.topic : '',
      mode: raw?.mode === 'council' ? 'council' : 'debate',
      turns: typeof raw?.turns === 'number' ? raw.turns : null,
      seats: Array.isArray(raw?.seats) ? raw.seats : [],
      messages: Array.isArray(raw?.messages) ? raw.messages : [],
      closed: raw?.closed === true,
      waitingOn: typeof raw?.waitingOn === 'string' ? raw.waitingOn : null,
    }
    if (answer.topic === '') return <Setup call={call} />
    return <Live answer={answer} call={call} />
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Board, slots: ['Card.children'] }] },
})
