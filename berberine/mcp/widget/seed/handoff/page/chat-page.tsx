import { useState, type CSSProperties } from 'react'
import { useCall } from '@berberine/widget-kit'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ageOf, type Chat } from './data.ts'
import { ClosedTodos, TodoList } from './todo-list.tsx'
import type { View } from './view-switch.tsx'

export function ChatPage({ chat, cloth, view, now, say }: { chat: Chat, cloth: string, view: View, now: number, say: (text: string) => void }) {
  const call = useCall()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { source, chatId, updatedAt, done } = chat
  const todos = (chat.todos ?? []).filter((todo) => todo.closedAt === undefined && (view === 'all' || !todo.done))
  const closed = (chat.todos ?? []).filter((todo) => todo.closedAt !== undefined)

  const send = async (action: string, args: Record<string, unknown>, said: string) => {
    setBusy(true)
    setError('')
    say('')
    try {
      const answer = await call(action, { source, chatId, ...args })
      if (answer.ok) say(said)
      else setError(answer.message)
    } catch {
      setError('That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const run = (action: string, args: Record<string, unknown>, said = '') => { void send(action, args, said) }

  return (
    <article className="page" style={{ '--binding': cloth } as CSSProperties}>
      <div className="byline">
        <span>{chat.place || source}</span>
        <time title={new Date(updatedAt).toLocaleString()}>{ageOf(now, updatedAt)}</time>
      </div>
      <h2>{chat.title}</h2>
      <p className="leftoff">{(!done && chat.next) || chat.summary || 'No summary yet.'}</p>
      {todos.length > 0 && <TodoList todos={todos} busy={busy} run={run} />}
      {view === 'all' && closed.length > 0 && <ClosedTodos todos={closed} busy={busy} run={run} />}
      <div className="acts">
        {chat.opens && <Button size="sm" variant={chat.waiting && !done ? 'default' : 'outline'} disabled={busy} onClick={() => { run('open', {}) }}>Open chat</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { run('setDone', { updatedAt, done: !done }, done ? `Back on the shelf: ${chat.title}` : `Put away: ${chat.title}`) }}>
          {done ? 'Take it out again' : 'Put it away'}
        </Button>
      </div>
      {error !== '' && <p role="alert">{error}</p>}
    </article>
  )
}
