import { Button } from '@berberine/shell/ui/button.tsx'
import type { Answer, DayData, Line, Run } from './data.ts'
import { When } from './lines.tsx'
import { dayName } from './time.ts'
import type { RulerHands } from './use-ruler.ts'

const LONG = 160
const SHOWN_NOTES = 8
const SAVED_MS = 60_000

function Reply({ line }: { line: Line }) {
  if (line.text.length <= LONG) return <p className="reply"><span><b>Morning </b>{line.text}</span><When at={line.at} /></p>
  return (
    <details className="long">
      <summary className="reply"><span><b>Morning </b>{line.text.slice(0, 120).replace(/\s+\S*$/, '')}…</span><When at={line.at} /></summary>
      <p>{line.text}</p>
    </details>
  )
}

function OwnNote({ line, hands, run }: { line: Line, hands: RulerHands, run: Run }) {
  const id = String(line.at)
  return (
    <div className={hands.held?.id === id ? 'slip own held' : 'slip own'} {...hands.grab({ kind: 'note', id, label: line.text })}>
      <p>{line.text}</p>
      <When at={line.at} />
      <div className="choose">
        <Button size="sm" variant="outline" aria-label={`Put it on the ruler: ${line.text}`} onClick={() => { void run('plant', { at: line.at }) }}>Put it on the ruler</Button>
        <Button size="sm" variant="ghost" aria-label={`Let it go: ${line.text}`} onClick={() => { void run('letgo', { at: line.at }) }}>Let it go</Button>
      </div>
    </div>
  )
}

export function LooseNotes({ data, hands, run }: { data: DayData, hands: RulerHands, run: Run }) {
  const loose = data.talk.filter((line) => line.about === undefined && (line.until ?? '') <= data.today && (line.by === 'user' || line.day === data.today))
  const [note, ...older] = loose.slice(-SHOWN_NOTES).reverse()
  if (note === undefined) return null
  const show = (line: Line) => (line.by === 'user' ? <OwnNote key={line.at} line={line} hands={hands} run={run} /> : <Reply key={line.at} line={line} />)
  return (
    <>
      <div className="notes">{show(note)}</div>
      {older.length > 0 && (
        <details className="older">
          <summary>{older.length === 1 ? '1 older note' : `${String(older.length)} older notes`}</summary>
          <div className="notes">{older.map(show)}</div>
        </details>
      )}
    </>
  )
}

export function Answers({ answers, idsWith, run }: { answers: Answer[], idsWith: (id: string) => string[], run: Run }) {
  if (answers.length === 0) return null
  return (
    <div className="notes">
      {answers.map((answer) => (
        <div key={answer.id} className="slip away">
          <strong>{answer.title}</strong>
          <p className="reply"><span>{answer.text}</span><When at={answer.at} /></p>
          <div className="choose">
            <Button size="sm" variant="outline" aria-label={`Put it back: ${answer.title}`} onClick={() => { void run('pull', { id: answer.id, ids: idsWith(answer.id) }) }}>Put it back</Button>
            <Button size="sm" variant="ghost" aria-label={`Leave it: ${answer.title}`} onClick={() => { void run('leave', { id: answer.id }) }}>Leave it</Button>
          </div>
        </div>
      ))}
    </div>
  )
}

function placeOf(line: Line, today: string): string {
  const on = line.title === undefined ? '' : `On “${line.title}”`
  const back = line.until !== undefined && line.until > today ? `Comes back ${dayName(line.until)}` : ''
  return [on, back].filter(Boolean).join('. ')
}

export function OwnWords({ data, now }: { data: DayData, now: number }) {
  const mine = data.talk.filter((line) => line.by === 'user').reverse()
  const [last] = mine
  if (last === undefined) return null
  return (
    <>
      <details className="mine">
        <summary>Everything you wrote</summary>
        {mine.map((line) => <div key={line.at}><p>{line.text}</p><small>{placeOf(line, data.today)}</small><When at={line.at} /></div>)}
      </details>
      {last.title !== undefined && last.answer !== true && now - last.at < SAVED_MS && (
        <p role="status" className="kept">Saved on “{last.title}”: {last.text}<small>Your agent reads it on its next run.</small></p>
      )}
    </>
  )
}
