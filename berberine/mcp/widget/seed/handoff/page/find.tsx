import { useEffect, useRef, type RefObject } from 'react'
import { Input } from '@berberine/shell/ui/input.tsx'
import { ageOf, keyOf, TAG_LABELS, type Chat, type Todo } from './data.ts'

const MAX_TODOS = 3

export interface Found { chat: Chat, todos: Todo[] }

export const wordsOf = (query: string): string[] => query.toLowerCase().split(/\s+/).filter((word) => word !== '')

const hasAll = (text: string, words: string[]) => words.every((word) => text.toLowerCase().includes(word))
const hasAny = (text: string, words: string[]) => words.some((word) => text.toLowerCase().includes(word))
const goalOf = (todo: Todo) => [todo.text, ...(todo.stages ?? []).map((stage) => stage.name), ...(todo.tags ?? []).map((tag) => TAG_LABELS[tag])].join('\n')

function find(chat: Chat, words: string[]): (Found & { rank: number }) | undefined {
  const goals = (chat.todos ?? []).filter((todo) => todo.closedAt === undefined)
  const all = [chat.title, chat.next, chat.summary, chat.place || chat.source, ...goals.map(goalOf)].join('\n')
  if (!hasAll(all, words)) return undefined
  const exact = goals.filter((todo) => hasAll(goalOf(todo), words))
  const todos = exact.length > 0 ? exact : goals.filter((todo) => hasAny(goalOf(todo), words))
  const rank = hasAll(chat.title, words) ? 0 : exact.length > 0 ? 1 : 2
  return { chat, todos: todos.toSorted((a, b) => Number(a.done) - Number(b.done)), rank }
}

export const findChats = (chats: Chat[], words: string[]): Found[] =>
  chats.map((chat) => find(chat, words)).filter((one) => one !== undefined).toSorted((a, b) => a.rank - b.rank)

export function Marked({ text, words }: { text: string, words: string[] }) {
  if (words.length === 0) return text
  const parts = words.toSorted((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text.split(new RegExp(`(${parts.join('|')})`, 'gi')).map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : part))
}

export function MarkedGoal({ todo, words }: { todo: Todo, words: string[] }) {
  const isHit = words.length > 0 && hasAll(goalOf(todo), words)
  return <span data-hit={isHit || undefined}><Marked text={todo.text} words={isHit ? words : []} /></span>
}

export function useHitInView(words: string[], isPicked: boolean): RefObject<HTMLOListElement | null> {
  const list = useRef<HTMLOListElement>(null)
  const wanted = words.join(' ')
  useEffect(() => { list.current?.querySelector('[data-hit]')?.scrollIntoView({ block: 'nearest' }) }, [wanted, isPicked])
  return list
}

export function SearchField({ query, onQuery, onHidden, onEnter }: { query: string, onQuery: (query: string) => void, onHidden: () => void, onEnter: () => void }) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f' || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      if (field.current?.offsetParent === null) onHidden()
      requestAnimationFrame(() => { field.current?.select() })
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [onHidden])
  return (
    <div className="find" role="search">
      <Input
        ref={field} type="search" aria-label="Search chats and to-dos" placeholder="Search chats and to-dos" value={query}
        onChange={(event) => { onQuery(event.target.value) }} onKeyDown={(event) => { if (event.key === 'Enter') onEnter() }}
      />
    </div>
  )
}

function Hit({ found, words, isChosen, now, onChoose }: { found: Found, words: string[], isChosen: boolean, now: number, onChoose: () => void }) {
  const { chat, todos } = found
  const about = [chat.next, chat.summary].find((text) => hasAny(text, words))
  const more = todos.length - MAX_TODOS
  return (
    <button type="button" className="row" aria-current={isChosen} onClick={onChoose}>
      <b><Marked text={chat.title} words={words} /></b>
      <time>{ageOf(now, chat.updatedAt)}</time>
      {todos.slice(0, MAX_TODOS).map((todo) => <span key={todo.id} className={todo.done ? 'hit did' : 'hit'}><Marked text={todo.text} words={words} /></span>)}
      {more > 0 && <span className="more">{more} more</span>}
      {todos.length === 0 && !hasAll(chat.title, words) && about !== undefined && <span className="about"><Marked text={about} words={words} /></span>}
    </button>
  )
}

export function Results({ found, words, chosen, now, choose }: { found: Found[], words: string[], chosen: string, now: number, choose: (key: string) => void }) {
  return (
    <section className="group" aria-label="Search results">
      <h3 role="status">{found.length === 0 ? 'Nothing found' : `${String(found.length)} ${found.length === 1 ? 'chat' : 'chats'}`}</h3>
      {found.map((one) => <Hit key={keyOf(one.chat)} found={one} words={words} now={now} isChosen={keyOf(one.chat) === chosen} onChoose={() => { choose(keyOf(one.chat)) }} />)}
    </section>
  )
}
