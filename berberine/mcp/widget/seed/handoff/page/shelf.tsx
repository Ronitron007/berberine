import type { CSSProperties } from 'react'
import { bookSize, keyOf, openCount, type Chat } from './data.ts'

function Spine({ chat, cloth, isOut, onChoose }: { chat: Chat, cloth: string, isOut: boolean, onChoose: () => void }) {
  const count = openCount(chat)
  const label = [chat.title, chat.waiting && 'waiting for you', count > 0 && `${String(count)} left`].filter(Boolean).join(', ')
  const look = { '--binding': cloth, ...bookSize(chat) } as CSSProperties
  return (
    <button type="button" role="tab" aria-selected={isOut} title={chat.title} aria-label={label} className={['spine', isOut && 'out'].filter(Boolean).join(' ')} onClick={onChoose}>
      <span className="book" style={look}>
        <span>{chat.title}</span>
        <b>{count > 0 ? count : ''}</b>
        {chat.waiting && <i />}
      </span>
    </button>
  )
}

export function Shelf({ waiting, others, cloths, chosen, choose }: { waiting: Chat[], others: Chat[], cloths: Map<string, string>, chosen: string, choose: (key: string) => void }) {
  const chats = [...waiting, ...others]
  if (chats.length === 0) return null
  const label = [waiting.length > 0 && `${String(waiting.length)} waiting on you`, others.length > 0 && `${String(others.length)} open`].filter(Boolean).join(' · ')
  return (
    <div className="case">
      <h3>{label}</h3>
      <div className="shelf" role="tablist" aria-orientation="vertical" aria-label="Chats">
        {chats.map((chat) => (
          <Spine
            key={keyOf(chat)} chat={chat} cloth={cloths.get(keyOf(chat)) ?? ''} isOut={keyOf(chat) === chosen}
            onChoose={() => { choose(keyOf(chat)) }}
          />
        ))}
      </div>
    </div>
  )
}
