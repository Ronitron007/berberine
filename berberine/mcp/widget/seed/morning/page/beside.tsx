import { useEffect, useState } from 'react'
import type { SlotData } from '@berberine/shell/slot'
import { Composer } from '@berberine/shell/ui/composer.tsx'
import { useCall } from '@berberine/widget-kit'
import { Agreed, LooseQuestions, NewIdea } from './asked.tsx'
import type { DayData, Run } from './data.ts'
import type { Model } from './day-model.ts'
import { keepDraft, readDraft } from './drafts.ts'
import { Learned } from './learned.tsx'
import { Answers, LooseNotes, OwnWords } from './notes.tsx'
import { Past } from './past.tsx'
import type { RulerHands } from './use-ruler.ts'

function NoteBox() {
  const call = useCall()
  const [draft, setDraft] = useState(() => readDraft('note'))
  useEffect(() => { keepDraft('note', draft) }, [draft])
  const send = async (text: string) => {
    const reply = await call('comment', { text })
    return reply.ok ? { ok: true as const } : { ok: false as const, message: reply.message }
  }
  return (
    <div className="leave">
      <Composer label="Leave anything here" hideLabel value={draft} onValueChange={setDraft} rows={2} sendLabel="Leave it" placeholder="An idea, something that happened, anything" onSend={send} />
    </div>
  )
}

function Priorities({ core, hands }: { core: DayData['core'], hands: RulerHands }) {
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
    </details>
  )
}

export function Beside({ data, slot, opened, model, now, hands, run, status }: {
  data: DayData, slot: SlotData, opened: string, model: Model, now: number, hands: RulerHands, run: Run, status: { error: string, said: string }
}) {
  const { free, running } = model
  const idsWith = (id: string) => (running === null ? [...free.slice(0, 1), id, ...free.slice(1)] : [id, ...free])
  const earlier = data.days.slice(1)
  return (
    <aside>
      <p role="status" className={status.error === '' ? 'said' : 'bad'}>{status.error || status.said}</p>
      <LooseQuestions data={data} slot={slot} opened={opened} />
      <NewIdea data={data} slot={slot} run={run} />
      <Agreed owed={data.owed} run={run} />
      <NoteBox />
      <Answers answers={data.beside} idsWith={idsWith} run={run} />
      <LooseNotes data={data} hands={hands} run={run} />
      <OwnWords data={data} now={now} />
      <Priorities core={data.core} hands={hands} />
      <Learned data={data} run={run} />
      {earlier.length > 0 && (
        <details>
          <summary>Earlier days</summary>
          {earlier.map((day) => <Past key={day.day} {...day} lines={data.talk.filter((line) => line.about === `day:${day.day}` && line.answer !== true)} carryDone={hands.carryDone} />)}
        </details>
      )}
    </aside>
  )
}
