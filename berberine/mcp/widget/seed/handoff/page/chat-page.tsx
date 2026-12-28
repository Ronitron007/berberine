import { useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ageOf, type Chat } from './data.ts'
import { ClosedTodos, TodoList } from './todo-list.tsx'
import type { View } from './view-switch.tsx'

export function ChatPage({ chat, view, words, isPicked, now, onBack }: { chat: Chat, view: View, words: string[], isPicked: boolean, now: number, onBack: () => void }) {
  const call = useCall()
  const [error, setError] = useState('')
  const [said, say] = useState('')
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
    <article className="chat">
      <button type="button" className="back" onClick={onBack}>‹ All chats</button>
      <div className="body">
        <div className="byline">
          <span>{chat.place || source}</span>
          <time title={new Date(updatedAt).toLocaleString()}>{ageOf(now, updatedAt)}</time>
        </div>
        <h2>{chat.title}</h2>
        <p className="leftoff">{(!done && chat.next) || chat.summary || 'No summary yet.'}</p>
        {todos.length > 0 && <TodoList todos={todos} words={words} isPicked={isPicked} busy={busy} run={run} />}
        {view === 'all' && closed.length > 0 && <ClosedTodos todos={closed} busy={busy} run={run} />}
      </div>
      {error !== '' && <p role="alert">{error}</p>}
      <div role="status">{said}</div>
      <div className="foot">
        {chat.opens && <Button size="sm" variant={chat.waiting && !done ? 'default' : 'outline'} disabled={busy} onClick={() => { run('open', {}) }}>Open chat</Button>}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { run('setDone', { updatedAt, done: !done }, done ? `Back in the list: ${chat.title}` : `Put away: ${chat.title}`) }}>
          {done ? 'Bring it back' : 'Put it away'}
        </Button>
      </div>
    </article>
  )
}
