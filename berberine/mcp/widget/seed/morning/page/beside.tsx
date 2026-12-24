import { useState } from 'react'
import { SlotFrame, type SlotData } from '@berberine/shell/slot'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Composer } from '@berberine/shell/ui/composer.tsx'
import { useCall } from '@berberine/widget-kit'
import type { DayData, Run } from './data.ts'
import type { Model } from './day-model.ts'
import { Answers, LooseNotes, OwnWords } from './notes.tsx'
import { Past } from './past.tsx'
import type { RulerHands } from './use-ruler.ts'

function NoteBox() {
  const call = useCall()
  const [draft, setDraft] = useState('')
  const send = async (text: string) => {
    const reply = await call('comment', { text })
    return reply.ok ? { ok: true as const } : { ok: false as const, message: reply.message }
  }
  return <Composer label="Leave anything here" hideLabel value={draft} onValueChange={setDraft} rows={2} sendLabel="Leave it" placeholder="An idea, something that happened, anything" onSend={send} />
}

function Priorities({ core, hands, run }: { core: DayData['core'], hands: RulerHands, run: Run }) {
  const { held, over, grab } = hands
  const sideOf = (id: string) => {
    if (held?.kind !== 'area' || held.id === id || over?.drop !== `area:${id}`) return ''
    return over.after ? 'after' : 'before'
  }
  return (
    <details>
      <summary>What matters to you</summary>
      {core.areas.length === 0 && <p className="quiet">Nothing here yet. Tell your agent what matters most to you.</p>}
      <ol>
        {core.areas.map((area) => <li key={area.id} data-drop={`area:${area.id}`} className={sideOf(area.id)} {...grab({ kind: 'area', id: area.id, label: area.label })}>{area.label}</li>)}
      </ol>
      {core.lessons.length > 0 && <h2>What I’ve learned about you</h2>}
      {core.lessons.map((lesson) => (
        <div key={lesson} className="lesson">
          <span>{lesson}</span>
          <Button size="sm" variant="ghost" aria-label={`Not true: ${lesson}`} onClick={() => { void run('unlearn', { lesson }) }}>Not true</Button>
        </div>
      ))}
    </details>
  )
}

function SyncFeed({ feed }: { feed: DayData['feeds'][string] | undefined }) {
  const next = feed?.waiting === true ? feed.items?.[0]?.next : undefined
  return (
    <details>
      <summary>From your widgets</summary>
      <p className="feed"><strong>Sync</strong>{feed?.summary ?? 'No update yet'}{next !== undefined && <span>Next: {next}</span>}</p>
    </details>
  )
}

export function Beside({ data, slot, model, now, hands, run, status }: {
  data: DayData, slot: SlotData, model: Model, now: number, hands: RulerHands, run: Run, status: { error: string, said: string }
}) {
  const { free, running } = model
  const idsWith = (id: string) => (running === null ? [...free.slice(0, 1), id, ...free.slice(1)] : [id, ...free])
  const earlier = data.days.slice(1)
  return (
    <aside>
      <p role="status" className={status.error === '' ? 'said' : 'bad'}>{status.error || status.said}</p>
      <NoteBox />
      <Answers answers={data.beside} idsWith={idsWith} run={run} />
      <LooseNotes data={data} hands={hands} run={run} />
      <OwnWords data={data} now={now} />
      <SlotFrame data={slot} id="main" hint="Your agent can ask you something here." />
      <Priorities core={data.core} hands={hands} run={run} />
      {earlier.length > 0 && (
        <details>
          <summary>Earlier days</summary>
          {earlier.map((day) => <Past key={day.day} {...day} lines={data.talk.filter((line) => line.about === `day:${day.day}`)} carryDone={hands.carryDone} />)}
        </details>
      )}
      <SyncFeed feed={data.feeds.handoff} />
    </aside>
  )
}
