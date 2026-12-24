import { createLibrary, defineComponent } from '@openuidev/react-lang'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { ChatPage } from './chat-page.tsx'
import { ageOf, chatList, keyOf, openCount, type Chat } from './data.ts'
import { Shelf } from './shelf.tsx'
import { useView, ViewSwitch } from './view-switch.tsx'

const AGE_MS = 30_000
const NO_CHATS = 'Claude Code sessions of the Claude app come here by themselves. In any other chat, ask your agent to save it in Sync.'

function PutAway({ chats, now, choose }: { chats: Chat[], now: number, choose: (key: string) => void }) {
  return (
    <details className="fold">
      <summary>Put away · {chats.length}</summary>
      {chats.map((chat) => (
        <button type="button" key={keyOf(chat)} className="line" onClick={() => { choose(keyOf(chat)) }}>
          <span>{chat.title}</span>
          <time>{ageOf(now, chat.updatedAt)}</time>
        </button>
      ))}
    </details>
  )
}

function Chats({ entries, problem }: { entries: Chat[], problem: string | undefined }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, AGE_MS)
    return () => { clearInterval(timer) }
  }, [])
  const [said, say] = useState('')
  const [chosen, choose] = useState('')
  const [view, setView] = useView()
  const chats = view === 'open' ? entries.filter((chat) => openCount(chat) > 0) : entries
  const open = chats.filter((chat) => !chat.done)
  const away = chats.filter((chat) => chat.done)
  const waiting = open.filter((chat) => chat.waiting)
  const others = open.filter((chat) => !chat.waiting)
  const shown = chats.find((chat) => keyOf(chat) === chosen) ?? waiting[0] ?? others[0]
  const shownKey = shown === undefined ? '' : keyOf(shown)
  return (
    <section className="handoffs">
      {entries.length > 0 && <ViewSwitch view={view} onView={setView} />}
      <Shelf label={`Waiting on you · ${String(waiting.length)}`} chats={waiting} chosen={shownKey} choose={choose} />
      <Shelf label={`Open · ${String(others.length)}`} chats={others} chosen={shownKey} choose={choose} />
      {shown !== undefined && <ChatPage key={shownKey} chat={shown} view={view} now={now} say={say} />}
      {shown === undefined && away.length > 0 && <h2 className="calm">Every chat is put away</h2>}
      {entries.length > 0 && chats.length === 0 && <h2 className="calm">No open to-dos</h2>}
      {entries.length === 0 && <Empty className="nothing" title="No chats yet" hint={NO_CHATS} />}
      <div role="status">{said}</div>
      {problem !== undefined && <p role="alert">{problem}</p>}
      {away.length > 0 && <PutAway chats={away} now={now} choose={choose} />}
    </section>
  )
}

const Handoff = defineComponent({
  name: 'Handoff',
  description: 'Where each conversation stopped, as books on a shelf',
  props: z.object({ value: z.unknown().nullable() }),
  component: function Handoff({ props }) {
    if (props.value === null || props.value === undefined) return <div className="brne-skeleton" aria-label="Loading chats" />
    const { data } = chatList.safeParse(props.value)
    return data === undefined ? <p role="alert">Could not read chat updates.</p> : <Chats entries={data.entries} problem={data.problem} />
  },
})

export const library = createLibrary({ root: 'Handoff', components: [Handoff] })
