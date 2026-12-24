import type { Touch } from './data.ts'
import { clock, length, midnight, MINUTE } from './time.ts'

const DAY = 24 * 60 * MINUTE
const SHOWN_DAYS = 7
const RISE_PX = 30

const minuteOf = (touch: Touch) => (touch.at - midnight(touch.day)) / MINUTE
const daysBefore = (day: string, today: string) => Math.round((midnight(today) - midnight(day)) / DAY)
const weekday = (day: string, style: 'short' | 'long') => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: style })

function compare(now: Touch, before: Touch, today: string): string {
  const earlier = Math.round(minuteOf(before) - minuteOf(now))
  const than = daysBefore(before.day, today) === 1 ? 'yesterday' : weekday(before.day, 'long')
  if (Math.abs(earlier) < 5) return `, about the same as ${than}`
  return `, ${length(Math.abs(earlier))} ${earlier > 0 ? 'earlier' : 'later'} than ${than}`
}

export function FirstTouches({ touches, today }: { touches: Touch[], today: string }) {
  const recent = touches.filter((touch) => touch.day <= today && daysBefore(touch.day, today) < SHOWN_DAYS)
  if (recent.length === 0) return null
  const now = recent.find((touch) => touch.day === today)
  const before = recent.findLast((touch) => touch.day < today)
  const minutes = recent.map(minuteOf)
  const latest = Math.max(...minutes)
  const span = Math.max(60, latest - Math.min(...minutes))
  const stem = (touch: Touch) => 4 + (latest - minuteOf(touch)) / span * RISE_PX
  const name = (touch: Touch, style: 'short' | 'long') => (touch.day === today ? 'Today' : weekday(touch.day, style))
  const lead = now === undefined ? 'First touch each day' : `First touch today${before === undefined ? '' : compare(now, before, today)}`
  return (
    <div className="row touches">
      <time>{now !== undefined && clock(now.at)}</time>
      <div>
        <p>{lead}</p>
        {before !== undefined && (
          <div className="mornings" style={{ height: `calc(2.7em + ${String(4 + Math.max(...recent.map(stem)))}px)` }} role="img" aria-label={recent.map((touch) => `${name(touch, 'long')} ${clock(touch.at)}`).join(', ')}>
            {recent.toReversed().map((touch) => (
              <div key={touch.day} className={touch === now ? 'on' : ''}>
                <b>{clock(touch.at).replace(' AM', '')}</b>
                <i style={{ height: stem(touch) }} />
                <span>{name(touch, 'short')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
