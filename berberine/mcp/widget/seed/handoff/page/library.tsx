import { createLibrary, defineComponent } from '@openuidev/react-lang'
import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { ChatPage } from './chat-page.tsx'
import { ChatGroup, PutAway } from './chat-list.tsx'
import { chatList, keyOf, openCount, type Chat } from './data.ts'
import { findChats, Results, SearchField, wordsOf } from './find.tsx'
import { useView, ViewSwitch } from './view-switch.tsx'

const AGE_MS = 30_000
const NO_CHATS = 'Claude Code sessions of the Claude app come here by themselves. In any other chat, ask your agent to save it in Sync.'

function Chats({ entries, problem }: { entries: Chat[], problem: string | undefined }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, AGE_MS)
    return () => { clearInterval(timer) }
  }, [])
  const [chosen, choose] = useState('')
  const [held, hold] = useState('')
  const [view, setView] = useView()
  const [query, setQuery] = useState('')
  const words = wordsOf(query)
  const showList = useCallback(() => { choose('') }, [])
  const search = (next: string) => {
    setQuery(next)
    if (wordsOf(next).join(' ') === words.join(' ')) return
    hold('')
    if (wordsOf(next).length > 0) choose('')
  }
  const isSearch = words.length > 0
  const found = isSearch ? findChats(entries, words) : []
  const chats = view === 'open' ? entries.filter((chat) => openCount(chat) > 0) : entries
  const open = chats.filter((chat) => !chat.done)
  const away = chats.filter((chat) => chat.done)
  const waiting = open.filter((chat) => chat.waiting)
  const others = open.filter((chat) => !chat.waiting)
  const picked = (isSearch ? entries : chats).find((chat) => keyOf(chat) === chosen)
  const first = (isSearch ? entries : open).find((chat) => keyOf(chat) === held) ?? (isSearch ? found[0]?.chat : waiting[0] ?? others[0])
  const firstKey = first === undefined ? '' : keyOf(first)
  if (firstKey !== held) hold(firstKey)
  const shown = picked ?? first
  const shownKey = shown === undefined ? '' : keyOf(shown)
  if (entries.length === 0) return <Empty className="nothing" title="No chats yet" hint={problem ?? NO_CHATS} />
  return (
    <section className={['sync', picked && 'picked', shown === undefined && !isSearch && 'alone'].filter(Boolean).join(' ')}>
      <nav className="list" aria-label="Chats">
        <SearchField query={query} onQuery={search} onHidden={showList} onEnter={() => { if (isSearch) choose(shownKey) }} />
        <div className="rows">
          {isSearch ? <Results found={found} words={words} now={now} chosen={shownKey} choose={choose} /> : (
            <>
              <ChatGroup label="Waiting on you" chats={waiting} isWaiting chosen={shownKey} choose={choose} />
              <ChatGroup label="Open" chats={others} chosen={shownKey} choose={choose} />
              {open.length === 0 && <h2 className="calm">{away.length > 0 ? 'Every chat is put away' : 'No open to-dos'}</h2>}
              <PutAway chats={away} now={now} chosen={shownKey} choose={choose} />
            </>
          )}
        </div>
        {problem !== undefined && <p role="alert">{problem}</p>}
        {!isSearch && <div className="foot"><ViewSwitch view={view} onView={(next) => { if (picked === undefined) choose(''); setView(next) }} /></div>}
      </nav>
      {shown !== undefined && <ChatPage key={shownKey} chat={shown} view={isSearch ? 'all' : view} words={words} isPicked={picked !== undefined} now={now} onBack={showList} />}
    </section>
  )
}

const Handoff = defineComponent({
  name: 'Handoff',
  description: 'Where each conversation stopped, and what it still has to do',
  props: z.object({ value: z.unknown().nullable() }),
  component: function Handoff({ props }) {
    if (props.value === null || props.value === undefined) return <div className="brne-skeleton" aria-label="Loading chats" />
    const { data } = chatList.safeParse(props.value)
    return data === undefined ? <p role="alert">Could not read chat updates.</p> : <Chats entries={data.entries} problem={data.problem} />
  },
})

export const library = createLibrary({ root: 'Handoff', components: [Handoff] })
