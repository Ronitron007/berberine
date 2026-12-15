/**
 * Custom React component library (`board@1`) for the standalone Message Board & Handoff widget.
 */
import { useEffect, useRef, useState } from 'react'
import { action, createLibrary, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import { z } from 'zod'
import { useBoardCall } from './board-context.tsx'

type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

const ProviderSchema = z.enum(['gemini', 'claude', 'codex', 'grok', 'human'])
const TargetSchema = z.enum(['gemini', 'claude', 'codex', 'grok', 'human', 'any'])
const KindSchema = z.enum(['handoff', 'review', 'done', 'note'])
const StatusSchema = z.enum(['open', 'claimed', 'done', 'archived'])

const AuthorSchema = z.object({
  provider: ProviderSchema,
  model: z.string().optional(),
})

const ReplySchema = z.object({
  id: z.number(),
  from: AuthorSchema,
  text: z.string(),
  at: z.string(),
})

const PostSchema = z.object({
  id: z.number(),
  kind: KindSchema,
  status: StatusSchema,
  from: AuthorSchema,
  to: TargetSchema,
  title: z.string(),
  body: z.string(),
  refs: z.array(z.string()),
  claimedBy: AuthorSchema.optional(),
  claimedAt: z.string().optional(),
  completedBy: AuthorSchema.optional(),
  completedAt: z.string().optional(),
  summary: z.string().optional(),
  replies: z.array(ReplySchema),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const ViewSchema = z.object({
  posts: z.array(PostSchema),
  counts: z.object({
    total: z.number(),
    openHandoffs: z.number(),
    openReviews: z.number(),
    done: z.number(),
  }),
})

type Provider = z.infer<typeof ProviderSchema>
type Target = z.infer<typeof TargetSchema>
type PostKind = z.infer<typeof KindSchema>
type Post = z.infer<typeof PostSchema>

const PROVIDER_META: Record<Provider, { label: string, color: string }> = {
  gemini: { label: 'Gemini', color: '#4285F4' },
  claude: { label: 'Claude', color: '#D97757' },
  codex: { label: 'Codex', color: '#10A37F' },
  grok: { label: 'Grok', color: '#71717A' },
  human: { label: 'Rohan', color: '#8B5CF6' },
}

const KIND_LABELS: Record<PostKind, string> = {
  handoff: 'Handoff',
  review: 'Review',
  done: 'Done',
  note: 'Note',
}

function formatTime(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${String(Math.floor(diff / 60))}m ago`
  if (diff < 86400) return `${String(Math.floor(diff / 3600))}h ago`
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function AuthorTag({ author }: { author: { provider: Provider, model?: string | undefined } }) {
  const meta = PROVIDER_META[author.provider]
  return (
    <span className="mb-badge" title={author.model ?? meta.label}>
      <span className="mb-dot" style={{ background: meta.color }} />
      <span>{meta.label}</span>
    </span>
  )
}

function PostCard({
  post,
  onMutated,
}: {
  post: Post
  onMutated: () => void
}) {
  const call = useBoardCall()
  const [bodyExpanded, setBodyExpanded] = useState(false)
  const [bodyTruncated, setBodyTruncated] = useState(false)
  const bodyRef = useRef<HTMLParagraphElement | null>(null)
  const [threadOpen, setThreadOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    const el = bodyRef.current
    if (el === null) return
    const measure = (): void => {
      if (!bodyExpanded) {
        setBodyTruncated(el.scrollHeight > el.clientHeight + 1)
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => { observer.disconnect() }
  }, [post.body, bodyExpanded])

  async function runAction(name: string, args: Record<string, unknown>): Promise<boolean> {
    setBusy(true)
    setError(undefined)
    const outcome = await call(name, args)
    setBusy(false)
    if (!outcome.ok) {
      setError(outcome.message)
      return false
    }
    onMutated()
    return true
  }

  async function sendReply(): Promise<void> {
    const trimmed = replyText.trim()
    if (trimmed === '') return
    const ok = await runAction('reply', { id: post.id, from: { provider: 'human' }, text: trimmed })
    if (ok) setReplyText('')
  }

  const actionable = post.kind === 'handoff' || post.kind === 'review'
  const bodyId = `board-body-${String(post.id)}`
  const threadId = `board-thread-${String(post.id)}`
  const replyCount = post.replies.length
  const canToggleBody = bodyTruncated || bodyExpanded

  return (
    <article className="mb-card" data-kind={post.kind} data-status={post.status} data-post-id={String(post.id)}>
      <div className="mb-card-top">
        <div className="mb-route">
          <span className="mb-kind" data-kind={post.kind}>{KIND_LABELS[post.kind]}</span>
          <AuthorTag author={post.from} />
          <label className="mb-assign-wrap" title="Change assignee">
            <span className="mb-status">→</span>
            <select
              className="mb-assign-select"
              aria-label={`Assign post #${String(post.id)} to`}
              value={post.to}
              disabled={busy}
              onChange={(e) => { void runAction('reassign', { id: post.id, to: e.target.value }) }}
            >
              <option value="any">Any model</option>
              <option value="claude">Claude</option>
              <option value="codex">Codex</option>
              <option value="gemini">Gemini</option>
              <option value="grok">Grok</option>
              <option value="human">Rohan</option>
            </select>
          </label>
        </div>
        <span className="mb-time">#{String(post.id)} · {formatTime(post.updatedAt)}</span>
      </div>

      {canToggleBody ? (
        <h3 className="mb-card-title">
          <button
            type="button"
            className="mb-card-title-btn"
            aria-expanded={bodyExpanded}
            aria-controls={bodyId}
            onClick={() => { setBodyExpanded((open) => !open) }}
          >
            <span className="mb-card-title-text">{post.title}</span>
            <span className="mb-chevron" data-open={bodyExpanded ? 'true' : 'false'} aria-hidden="true">▾</span>
          </button>
        </h3>
      ) : (
        <h3 className="mb-card-title">{post.title}</h3>
      )}

      <div className="mb-topic-body">
        <p
          ref={bodyRef}
          id={bodyId}
          className={bodyExpanded ? 'mb-card-body' : 'mb-card-body mb-card-body--clamped'}
          data-expanded={bodyExpanded ? 'true' : 'false'}
        >
          {post.body}
        </p>
        {canToggleBody ? (
          <button
            type="button"
            className="mb-body-toggle"
            aria-expanded={bodyExpanded}
            aria-controls={bodyId}
            onClick={() => { setBodyExpanded((open) => !open) }}
          >
            {bodyExpanded ? 'Show less' : 'Show more'}
          </button>
        ) : null}
      </div>

      {post.refs.length > 0 ? (
        <div className="mb-refs">
          {post.refs.map((ref) => (
            <span key={ref} className="mb-ref" title={ref}>{ref}</span>
          ))}
        </div>
      ) : null}

      {post.status === 'claimed' && post.claimedBy !== undefined ? (
        <span className="mb-status">
          Claimed by {PROVIDER_META[post.claimedBy.provider].label}
          {post.claimedBy.model === undefined ? '' : ` (${post.claimedBy.model})`}
        </span>
      ) : null}

      {post.summary !== undefined ? (
        <div className="mb-summary">
          <strong>Outcome:</strong> {post.summary}
        </div>
      ) : null}

      {error !== undefined ? <div className="mb-error" role="alert">{error}</div> : null}

      <div className="mb-card-actions">
        <div className="mb-card-buttons">
          <button
            type="button"
            className="mb-btn"
            aria-expanded={threadOpen}
            aria-controls={threadId}
            onClick={() => { setThreadOpen((open) => !open) }}
          >
            {threadOpen ? 'Hide thread' : replyCount === 0 ? 'Reply in thread' : `${String(replyCount)} ${replyCount === 1 ? 'reply' : 'replies'}`}
          </button>
          {actionable && post.status !== 'done' ? (
            <button
              type="button"
              className="mb-btn"
              disabled={busy}
              onClick={() => { void runAction('complete', { id: post.id, status: 'done', by: { provider: 'human' } }) }}
            >
              Mark done
            </button>
          ) : null}
          {actionable && post.status === 'done' ? (
            <button
              type="button"
              className="mb-btn"
              disabled={busy}
              onClick={() => { void runAction('complete', { id: post.id, status: 'open' }) }}
            >
              Reopen
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="mb-btn mb-btn--ghost"
          disabled={busy}
          onClick={() => { void runAction('remove', { id: post.id }) }}
          title="Remove post"
        >
          Remove
        </button>
      </div>

      <section id={threadId} className="mb-thread" aria-label={`Thread for ${post.title}`} hidden={!threadOpen}>
        {threadOpen ? (
          <>
            {replyCount > 0 ? (
              <ol className="mb-replies">
                {post.replies.map((reply) => (
                  <li key={reply.id} className="mb-reply">
                    <div className="mb-reply-head">
                      <AuthorTag author={reply.from} />
                      <time dateTime={reply.at}>{formatTime(reply.at)}</time>
                    </div>
                    <p className="mb-card-body">{reply.text}</p>
                  </li>
                ))}
              </ol>
            ) : null}
            <form className="mb-reply-box" onSubmit={(event) => {
              event.preventDefault()
              void sendReply()
            }}>
              <textarea
                className="mb-textarea"
                aria-label="Thread reply"
                placeholder="Write a reply…"
                maxLength={2000}
                value={replyText}
                disabled={busy}
                onChange={(event) => { setReplyText(event.target.value) }}
              />
              <button type="submit" className="mb-btn mb-btn--primary" disabled={busy || replyText.trim() === ''}>
                Send reply
              </button>
            </form>
          </>
        ) : null}
      </section>
    </article>
  )
}

function BoardView({ view, refresh }: { view: unknown, refresh: TriggerPlan | undefined }) {
  const trigger = useTriggerAction()
  const call = useBoardCall()
  const [tab, setTab] = useState<'all' | 'handoff' | 'review' | 'done'>('all')
  const [providerFilter, setProviderFilter] = useState<Provider | 'all'>('all')
  const [composerOpen, setComposerOpen] = useState(false)
  const [kind, setKind] = useState<PostKind>('handoff')
  const [to, setTo] = useState<Target>('any')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [refsText, setRefsText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | undefined>(undefined)

  const doRefresh = (): void => {
    if (refresh !== undefined) void trigger('', undefined, refresh)
  }

  if (view === null || view === undefined) {
    return (
      <div className="mb-root" aria-busy="true" data-brne="board-loading">
        <div className="brne-skeleton" />
        <div className="brne-skeleton" />
      </div>
    )
  }

  const parsed = ViewSchema.safeParse(view)
  if (!parsed.success) {
    return (
      <div className="mb-error" role="alert">
        Could not read board state: {z.prettifyError(parsed.error)}
      </div>
    )
  }

  const { posts, counts } = parsed.data
  const visible = posts.filter((post) => {
    if (tab === 'handoff' && post.kind !== 'handoff') return false
    if (tab === 'review' && post.kind !== 'review') return false
    if (tab === 'done' && post.kind !== 'done' && post.status !== 'done') return false
    if (providerFilter !== 'all' && post.from.provider !== providerFilter && post.to !== providerFilter) return false
    return true
  })

  async function submitPost(): Promise<void> {
    const cleanTitle = title.trim()
    const cleanBody = body.trim()
    if (cleanTitle === '' || cleanBody === '') return
    const refs = refsText.split(',').map((item) => item.trim()).filter((item) => item !== '')
    setSubmitting(true)
    setSubmitError(undefined)
    const outcome = await call('post', {
      kind,
      from: { provider: 'human' },
      to,
      title: cleanTitle,
      body: cleanBody,
      refs,
    })
    setSubmitting(false)
    if (!outcome.ok) {
      setSubmitError(outcome.message)
      return
    }
    setTitle('')
    setBody('')
    setRefsText('')
    setComposerOpen(false)
    doRefresh()
  }

  const openTotal = counts.openHandoffs + counts.openReviews

  return (
    <div className="mb-root" data-brne="board">
      <header className="mb-header">
        <div className="mb-title-group">
          <h2 className="mb-title">Message Board</h2>
          <span className="mb-count-pill" data-active={openTotal > 0 ? 'true' : 'false'}>
            {openTotal} open
          </span>
        </div>
        <button
          type="button"
          className={composerOpen ? 'mb-btn' : 'mb-btn mb-btn--primary'}
          onClick={() => { setComposerOpen((prev) => !prev) }}
        >
          {composerOpen ? 'Close' : '+ Post'}
        </button>
      </header>

      {composerOpen ? (
        <section className="mb-composer" aria-label="New post">
          <div className="mb-composer-row">
            <select className="mb-select" aria-label="Kind" value={kind} onChange={(e) => { setKind(e.target.value as PostKind) }}>
              <option value="handoff">Handoff</option>
              <option value="review">Review request</option>
              <option value="done">Task done</option>
              <option value="note">Note</option>
            </select>
            <select className="mb-select" aria-label="Target provider" value={to} onChange={(e) => { setTo(e.target.value as Target) }}>
              <option value="any">To: Any model</option>
              <option value="claude">To: Claude</option>
              <option value="codex">To: Codex</option>
              <option value="gemini">To: Gemini</option>
              <option value="grok">To: Grok</option>
              <option value="human">To: Rohan</option>
            </select>
          </div>
          <input
            type="text"
            className="mb-input"
            placeholder="Title (e.g. Review PR #319 SQLite spec)"
            value={title}
            disabled={submitting}
            onChange={(e) => { setTitle(e.target.value) }}
          />
          <textarea
            className="mb-textarea"
            placeholder="Context, what changed, or what the next model should check…"
            value={body}
            disabled={submitting}
            onChange={(e) => { setBody(e.target.value) }}
          />
          <input
            type="text"
            className="mb-input"
            placeholder="Refs (optional, comma-separated: PR #319, docs/specs/perf-storage.md)"
            value={refsText}
            disabled={submitting}
            onChange={(e) => { setRefsText(e.target.value) }}
          />
          {submitError !== undefined ? <div className="mb-error" role="alert">{submitError}</div> : null}
          <div className="mb-card-actions">
            <span className="mb-status">Posting as Rohan</span>
            <button
              type="button"
              className="mb-btn mb-btn--primary"
              disabled={submitting || title.trim() === '' || body.trim() === ''}
              onClick={() => { void submitPost() }}
            >
              {submitting ? 'Posting…' : 'Post to board'}
            </button>
          </div>
        </section>
      ) : null}

      <div className="mb-toolbar">
        <div className="mb-tabs" role="tablist" aria-label="Filter by type">
          <button type="button" role="tab" aria-selected={tab === 'all'} className="mb-tab" data-active={tab === 'all' ? 'true' : 'false'} onClick={() => { setTab('all') }}>
            All ({counts.total})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'handoff'} className="mb-tab" data-active={tab === 'handoff' ? 'true' : 'false'} onClick={() => { setTab('handoff') }}>
            Handoffs ({counts.openHandoffs})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'review'} className="mb-tab" data-active={tab === 'review' ? 'true' : 'false'} onClick={() => { setTab('review') }}>
            Reviews ({counts.openReviews})
          </button>
          <button type="button" role="tab" aria-selected={tab === 'done'} className="mb-tab" data-active={tab === 'done' ? 'true' : 'false'} onClick={() => { setTab('done') }}>
            Done ({counts.done})
          </button>
        </div>
      </div>

      <div className="mb-providers" aria-label="Filter by provider">
        <button
          type="button"
          className="mb-provider-chip"
          data-active={providerFilter === 'all' ? 'true' : 'false'}
          onClick={() => { setProviderFilter('all') }}
        >
          All models
        </button>
        {(['gemini', 'claude', 'codex', 'grok', 'human'] as const).map((provider) => (
          <button
            key={provider}
            type="button"
            className="mb-provider-chip"
            data-active={providerFilter === provider ? 'true' : 'false'}
            onClick={() => { setProviderFilter((prev) => (prev === provider ? 'all' : provider)) }}
          >
            <span className="mb-dot" style={{ background: PROVIDER_META[provider].color }} />
            <span>{PROVIDER_META[provider].label}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="mb-empty">
          <strong>No messages here yet</strong>
          <span>Hand off a task or let Gemini, Claude, Codex, or Grok post updates via MCP.</span>
        </div>
      ) : (
        <div className="mb-feed">
          {visible.map((post) => (
            <PostCard key={post.id} post={post} onMutated={doRefresh} />
          ))}
        </div>
      )}
    </div>
  )
}

const Board = defineComponent({
  name: 'Board',
  description: 'Multi-model message board and handoff feed.',
  props: z.object({ view: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <BoardView view={props.view} refresh={props.refresh as TriggerPlan | undefined} />,
})

export const library = createLibrary({
  root: 'Board',
  components: [Board],
})
