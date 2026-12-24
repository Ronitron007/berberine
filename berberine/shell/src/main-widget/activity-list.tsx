import { Fragment } from 'react'
import { Button } from '../ui/button.tsx'
import { Empty } from '../ui/empty.tsx'
import type { Activity, CallRow } from './activity-schema.ts'
import { callName, clockTime, dayName, resultText, timeTaken } from './activity-text.ts'
import { SectionProblem } from './settings.tsx'

export function CallNameParts({ call }: { call: CallRow }) {
  return (
    <span className="brnem-call-name" title={callName(call)}>
      {[call.tool, call.widget, call.action].map((part, index) => part === undefined ? null : (
        <Fragment key={index}>
          {index === 0 ? null : <span className="brnem-call-dot">{' · '}</span>}
          <span className="brnem-call-part">{part}</span>
        </Fragment>
      ))}
    </span>
  )
}

function CallLine({ call, now, onOpen }: { call: CallRow, now: number, onOpen: (id: string) => void }) {
  const taken = timeTaken(call, now)
  return (
    <li>
      <button type="button" className="brnem-call" onClick={() => { onOpen(call.id) }} data-brne="call" data-id={call.id} data-state={call.state.kind} data-failed={call.failed ? 'true' : 'false'}>
        <time className="brnem-call-time" dateTime={call.time}>{clockTime(call.time)}</time>
        <CallNameParts call={call} />
        <span className="brnem-call-result" title={resultText(call)} data-brne="call-result">{resultText(call)}</span>
        <span className="brnem-call-from">
          <span className="brnem-call-agent" title={call.agent} data-brne="call-agent">{call.agent}</span>
          {taken === undefined ? null : <span className="brnem-call-taken" data-brne="call-taken">{taken}</span>}
        </span>
      </button>
    </li>
  )
}

function daysOf(calls: readonly CallRow[], now: number): { name: string, calls: CallRow[] }[] {
  const days: { name: string, calls: CallRow[] }[] = []
  for (const call of calls) {
    const name = dayName(call.time, now)
    const last = days.at(-1)
    if (last?.name === name) last.calls.push(call)
    else days.push({ name, calls: [call] })
  }
  return days
}

function NoCalls({ activity, onShowAll }: { activity: Activity, onShowAll: () => void }) {
  if (activity.recorded > 0) {
    return <Empty title="No call matches the filters" action={<Button variant="outline" size="xs" onClick={onShowAll} data-brne="calls-show-all">Show all calls</Button>} />
  }
  return activity.recording.on
    ? <Empty title="No calls yet" hint="Each call shows here as soon as an agent uses berberine." />
    : <Empty title="Recording is off" hint="Turn on Record calls to see what agents do from now on." />
}

export function CallListView({ activity, error, now, onOpen, onShowAll }: {
  activity: Activity | undefined
  error: string | undefined
  now: number
  onOpen: (id: string) => void
  onShowAll: () => void
}) {
  const problem = error === undefined ? null : <SectionProblem text={error} />
  if (activity === undefined) return problem ?? <div className="flex flex-col gap-2 py-1" aria-busy="true" data-brne="calls-loading"><div className="brne-skeleton" /><div className="brne-skeleton" /></div>
  return (
    <>
      {problem}
      {activity.recording.on || activity.recorded === 0 ? null : <p className="brnem-section-note brnem-calls-note" data-brne="calls-off">Recording is off, so new calls do not show.</p>}
      {activity.calls.length === 0 ? <div className="brnem-calls-none" data-brne="calls-empty"><NoCalls activity={activity} onShowAll={onShowAll} /></div> : daysOf(activity.calls, now).map((day) => (
        <section key={day.name} aria-label={day.name}>
          <h3 className="brnem-group-head">{day.name}</h3>
          <ol className="brnem-calls">
            {day.calls.map((call) => <CallLine key={call.id} call={call} now={now} onOpen={onOpen} />)}
          </ol>
        </section>
      ))}
      {activity.matching <= activity.calls.length ? null : (
        <p className="brnem-section-note brnem-calls-note" data-brne="calls-more">
          The newest {activity.calls.length} of {activity.matching.toLocaleString()} calls. The filters also find the older ones.
        </p>
      )}
    </>
  )
}
