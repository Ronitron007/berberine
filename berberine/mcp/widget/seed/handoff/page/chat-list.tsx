import { ageOf, keyOf, openCount, type Chat } from './data.ts'

interface Choice { chosen: string, choose: (key: string) => void }

function Row({ chat, isChosen, onChoose, now }: { chat: Chat, isChosen: boolean, onChoose: () => void, now?: number }) {
  const count = openCount(chat)
  return (
    <button type="button" className="row" aria-current={isChosen} onClick={onChoose}>
      <b>{chat.title}</b>
      {now === undefined ? count > 0 && <small aria-label={`${String(count)} left`}>{count}</small> : <time>{ageOf(now, chat.updatedAt)}</time>}
      {!chat.done && chat.next !== '' && <p>{chat.next}</p>}
    </button>
  )
}

export function ChatGroup({ label, chats, isWaiting = false, chosen, choose }: Choice & { label: string, chats: Chat[], isWaiting?: boolean }) {
  if (chats.length === 0) return null
  return (
    <section className="group" aria-label={label}>
      <h3 className={isWaiting ? 'waits' : undefined}>{label}</h3>
      {chats.map((chat) => <Row key={keyOf(chat)} chat={chat} isChosen={keyOf(chat) === chosen} onChoose={() => { choose(keyOf(chat)) }} />)}
    </section>
  )
}

export function PutAway({ chats, now, chosen, choose }: Choice & { chats: Chat[], now: number }) {
  if (chats.length === 0) return null
  return (
    <details>
      <summary>Put away · {chats.length}</summary>
      {chats.map((chat) => <Row key={keyOf(chat)} chat={chat} now={now} isChosen={keyOf(chat) === chosen} onChoose={() => { choose(keyOf(chat)) }} />)}
    </details>
  )
}
