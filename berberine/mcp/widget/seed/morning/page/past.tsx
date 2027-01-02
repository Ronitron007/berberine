import type { Finished, Line, PastDay } from './data.ts'
import { Lines } from './lines.tsx'
import { dayName, length } from './time.ts'
import type { RulerHands } from './use-ruler.ts'

function Bar({ minutes, word }: { minutes: number, word: 'guessed' | 'taken' }) {
  return <div><b className={word} style={{ width: Math.min(300, minutes * 2) }} />{length(minutes)} {word}</div>
}

function Was({ done, carryDone }: { done: Finished, carryDone: RulerHands['carryDone'] }) {
  return (
    <div className="was" {...carryDone(done)}>
      <span>{done.title}</span>
      {done.planned !== undefined && <Bar minutes={done.planned} word="guessed" />}
      {done.minutes !== undefined && <Bar minutes={done.minutes} word="taken" />}
    </div>
  )
}

export function Past({ day, review, done, lines, carryDone }: PastDay & { lines: Line[], carryDone: RulerHands['carryDone'] }) {
  const count = done.length > 0 ? `${String(done.length)} done` : ''
  return (
    <details className="past">
      <summary><strong>{dayName(day)}</strong><span>{review === '' ? count : 'how it went'}</span></summary>
      <div className="row">
        <time />
        <div className="look">
          {review !== '' && <p>{review}</p>}
          {done.map((one) => <Was key={one.at} done={one} carryDone={carryDone} />)}
          <Lines about={`day:${day}`} label={`Write about ${dayName(day)}`} lines={lines} open />
        </div>
      </div>
    </details>
  )
}
