import { Button } from '@berberine/shell/ui/button.tsx'
import type { DayData, Run } from './data.ts'
import { FirstTouches } from './first-touches.tsx'

const DAY_STARTS = 4
const HOURS = Array.from({ length: 24 }, (_, index) => (index + DAY_STARTS) % 24)
const TICKS = HOURS.filter((_, index) => index % 6 === 0)
const hourName = (hour: number) => new Date(2000, 0, 1, hour).toLocaleTimeString('en-US', { hour: 'numeric' })

function UsedHours({ hours }: { hours: number[] }) {
  const most = Math.max(...hours)
  if (most <= 0) return null
  return (
    <>
      <h2>When you use Morning</h2>
      <div className="hours" role="img" aria-label={`Most around ${hourName(hours.indexOf(most))}`}>
        {HOURS.map((hour) => <i key={hour} title={`${hourName(hour)}: ${String(hours[hour] ?? 0)}`} style={{ height: `${String((hours[hour] ?? 0) / most * 100)}%` }} />)}
      </div>
      <div className="ticks">{TICKS.map((hour) => <small key={hour}>{hourName(hour)}</small>)}</div>
    </>
  )
}

export function Learned({ data, run }: { data: DayData, run: Run }) {
  const { lessons } = data.core
  return (
    <details className="learned">
      <summary>What I’ve learned about you</summary>
      {lessons.length === 0 && <p className="quiet">Nothing yet.</p>}
      {lessons.map((lesson) => (
        <div key={lesson} className="lesson">
          <span>{lesson}</span>
          <Button size="sm" variant="ghost" aria-label={`Not true: ${lesson}`} onClick={() => { void run('unlearn', { lesson }) }}>Not true</Button>
        </div>
      ))}
      {lessons.length > 0 && <small>Press Not true and no plan uses that line again.</small>}
      <FirstTouches touches={data.firstTouches} today={data.today} />
      <UsedHours hours={data.hours} />
    </details>
  )
}
