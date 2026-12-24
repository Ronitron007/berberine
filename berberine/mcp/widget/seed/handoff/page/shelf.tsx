import type { CSSProperties } from 'react'
import { bindingOf, keyOf, openCount, spineWidth, type Chat } from './data.ts'

function Spine({ chat, isOut, onChoose }: { chat: Chat, isOut: boolean, onChoose: () => void }) {
  const count = openCount(chat)
  const label = [chat.title, chat.waiting && 'waiting for you', count > 0 && `${String(count)} left`].filter(Boolean).join(', ')
  const look = { '--binding': bindingOf(chat), height: 24 + Math.min(count, 6) * 2, width: spineWidth(chat) } as CSSProperties
  return (
    <button type="button" role="tab" aria-selected={isOut} title={chat.title} aria-label={label} className={isOut ? 'spine out' : 'spine'} style={look} onClick={onChoose}>
      <span>{chat.title}</span>
      {count > 0 && <b>{count}</b>}
    </button>
  )
}

export function Shelf({ label, chats, chosen, choose }: { label: string, chats: Chat[], chosen: string, choose: (key: string) => void }) {
  if (chats.length === 0) return null
  return (
    <div className="case">
      <h3>{label}</h3>
      <div className="shelf" role="tablist" aria-label={label}>
        {chats.map((chat) => <Spine key={keyOf(chat)} chat={chat} isOut={keyOf(chat) === chosen} onChoose={() => { choose(keyOf(chat)) }} />)}
      </div>
    </div>
  )
}
