/** Personal threads stay in this widget's renderer, outside the agent-readable view and actions. */
import { createContext, useContext, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { z } from 'zod'
import { Lock, MessageCircle } from './icons.tsx'
import type { TrackerNode } from './schema.ts'

const threadSchema = z.array(z.object({
  id: z.string(), text: z.string(), created: z.number().int().min(0).max(8.64e15), edited: z.number().optional(),
}))
type Thread = z.infer<typeof threadSchema>

export interface CommentTarget { key: string, name: string }

export const CommentContext = createContext<{ repo: string, open: (target: CommentTarget) => void } | null>(null)

function useCommentContext() {
  const value = useContext(CommentContext)
  if (!value) throw new Error('Missing tracker comment context')
  return value
}

const prefix = 'tracker:private-comments:v1:'
function localKey(repo: string, kind: string, id: string): string {
  return prefix + JSON.stringify([repo, kind, id])
}

/** Keep the original URL keys. A chat can appear under multiple tree parents and in the rail. */
export function useItemKey(node: TrackerNode | undefined): string | undefined {
  const { repo } = useCommentContext()
  if (!node) return undefined
  const url = node.kind === 'issue' || node.kind === 'pr' ? node.links[0]?.url : undefined
  if (url) return prefix + url
  if (node.chat) return localKey(repo, 'chat', node.chat)
  return localKey(repo, 'node', node.id)
}

export function CommentButton({ kind, id, name }: {
  kind: 'chat' | 'board' | 'view' | 'column', id: string, name: string,
}) {
  const { repo, open } = useCommentContext()
  const key = localKey(repo, kind, id)
  const count = useThread(key).comments?.length
  const label = 'Private comments on ' + name
  return (
    <button type="button" className="brnet-comment-button" aria-label={label} title={label}
      onClick={event => { event.stopPropagation(); open({ key, name }) }}>
      <MessageCircle className="brnet-icon" aria-hidden="true" />
      {count || null}
    </button>
  )
}

export function CommentPanel({ target, onClose }: { target: CommentTarget, onClose: () => void }) {
  const thread = useThread(target.key)
  return (
    <section className="brnet-card" data-comments="true">
      <div className="brnet-card-title">
        <Lock className="brnet-icon" aria-hidden="true" /><strong>Private comments</strong>
        <button className="brnet-link" type="button" onClick={onClose}>Close</button>
      </div>
      <p className="brnet-card-line" title={target.name}>{target.name}</p>
      <Comments key={target.key} storageKey={target.key} name={target.name} thread={thread} />
    </section>
  )
}

function read(key: string): string | null | undefined {
  try { return window.localStorage.getItem(key) }
  catch (_storageUnavailable) { return undefined }
}

function decode(raw: string | null | undefined): Thread | undefined {
  if (raw === null) return []
  if (raw === undefined) return undefined
  try { return threadSchema.safeParse(JSON.parse(raw)).data }
  catch (_invalidJSON) { return undefined }
}

const changed = 'tracker-comments-changed'
function subscribe(update: () => void): () => void {
  window.addEventListener(changed, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(changed, update)
    window.removeEventListener('storage', update)
  }
}

export function useThread(storageKey: string | undefined) {
  const raw = useSyncExternalStore(subscribe, () => storageKey === undefined ? null : read(storageKey))
  const comments = useMemo(() => decode(raw), [raw])
  return { raw, comments }
}

export function CommentCount({ storageKey }: { storageKey: string }) {
  const count = useThread(storageKey).comments?.length
  if (!count) return null
  return (
    <span className="brnet-count" title="Private comments" aria-label={`${count} private comments`}>
      <MessageCircle className="brnet-icon" aria-hidden="true" />{count}
    </span>
  )
}

// Keep unfinished text while navigating between items, only until the page closes.
const drafts = new Map<string, string>()

export function Comments({ storageKey, name, thread }: {
  storageKey: string, name: string, thread: ReturnType<typeof useThread>,
}) {
  const [draft, setDraft] = useState(() => drafts.get(storageKey) ?? '')
  const [editing, setEditing] = useState<string>()
  const [deleting, setDeleting] = useState<string>()
  const [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const history = useRef<HTMLOListElement>(null)
  const { comments, raw } = thread
  if (comments === undefined) {
    return <p role="alert" className="brnet-error">Can’t read private comments. Check local storage and reopen the tracker. No comments were changed.</p>
  }

  const save = (next: Thread): boolean => {
    if (read(storageKey) !== raw) {
      window.dispatchEvent(new Event(changed))
      setError('Comments changed. Review them before saving again.')
      return false
    }
    try {
      if (next.length === 0) window.localStorage.removeItem(storageKey)
      else window.localStorage.setItem(storageKey, JSON.stringify(next))
    } catch (_writeFailed) {
      setError('Couldn’t save changes. Check available local storage and try again.')
      return false
    }
    window.dispatchEvent(new Event(changed))
    setError('')
    setDeleting(undefined)
    return true
  }
  const finishEdit = (): void => {
    setEditing(undefined)
    setDraft(drafts.get(storageKey) ?? '')
    setError('')
    input.current?.focus()
  }
  const submit = (): void => {
    const text = draft.trim()
    if (!text) return
    if (editing !== undefined) {
      if (!comments.some(item => item.id === editing)) {
        setError('This comment was removed. Copy your text before cancelling.')
        return
      }
      if (save(comments.map(item => item.id === editing ? { ...item, text, edited: Date.now() } : item))) finishEdit()
    } else if (save([{ id: crypto.randomUUID(), text, created: Date.now() }, ...comments])) {
      drafts.delete(storageKey)
      setDraft('')
      history.current?.scrollTo(0, 0)
      input.current?.focus()
    }
  }

  return (
    <div className="brnet-comments" data-brne="tracker-comments">
      <form onSubmit={event => { event.preventDefault(); submit() }}>
        <textarea
          ref={input} autoFocus rows={2} value={draft} spellCheck={false}
          aria-label={`Private comment on ${name}`} placeholder={`Add a private comment on ${name}…`}
          onChange={event => {
            const text = event.target.value
            setDraft(text)
            if (editing === undefined) {
              if (text) drafts.set(storageKey, text)
              else drafts.delete(storageKey)
            }
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              if (!event.repeat) submit()
            } else if (event.key === 'Escape' && editing !== undefined) finishEdit()
          }}
        />
        <div className="brnet-comment-tools">
          <span className="brnet-muted"><Lock className="brnet-icon" aria-hidden="true" /> Only in this tracker</span>
          {editing !== undefined && <button type="button" className="brnet-link" onClick={finishEdit}>Cancel</button>}
          <button className="brnet-refresh" type="submit" disabled={!draft.trim()} title="⌘ Enter or Ctrl Enter">
            {editing === undefined ? 'Add comment' : 'Save changes'}
          </button>
        </div>
        {error && <p role="alert" className="brnet-error">{error}</p>}
      </form>
      <ol className="brnet-list" ref={history} aria-label="Private comments" aria-live="polite">
        {comments.map(item => (
          <li key={item.id}>
            <div className="brnet-comment-tools">
              <time dateTime={new Date(item.created).toISOString()} className="brnet-muted">
                {new Date(item.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{item.edited !== undefined && ' · edited'}
              </time>
              {editing === item.id && <strong>Editing</strong>}
              {editing === undefined && (deleting === item.id
                ? <>
                  <button type="button" className="brnet-link" onClick={() => setDeleting(undefined)}>Cancel</button>
                  <button type="button" className="brnet-link brnet-error" onClick={() => save(comments.filter(other => other.id !== item.id))}>Confirm delete</button>
                </>
                : <>
                  <button type="button" className="brnet-link" onClick={() => {
                    setEditing(item.id)
                    setDeleting(undefined)
                    setDraft(item.text)
                    input.current?.focus()
                  }}>Edit</button>
                  <button type="button" className="brnet-link" onClick={() => setDeleting(item.id)}>Delete</button>
                </>
              )}
            </div>
            <p dir="auto">{item.text}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}
