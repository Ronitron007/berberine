import { useEffect, useMemo, useRef, useState } from 'react'
import { Select } from '../ui/select.tsx'
import { Toggle } from '../ui/toggle.tsx'
import { CallDetail } from './activity-detail.tsx'
import { CallListView } from './activity-list.tsx'
import { RecordingFoot } from './activity-recording.tsx'
import type { CallFilter, CallRow } from './activity-schema.ts'
import { useActivity } from './use-activity.ts'
import './activity.css'

const EVERY = 'every'
const NAME_MARK = '='

function NameFilter({ label, every, names, name, onName }: { label: string, every: string, names: readonly string[], name: string | undefined, onName: (name: string | undefined) => void }) {
  const known = name === undefined || names.includes(name) ? names : [...names, name]
  return (
    <Select label={label} value={name === undefined ? EVERY : `${NAME_MARK}${name}`}
      options={[{ value: EVERY, label: every }, ...known.map((one) => ({ value: `${NAME_MARK}${one}`, label: one }))]}
      onValueChange={(value) => { onName(value === EVERY ? undefined : value.slice(NAME_MARK.length)) }} />
  )
}

export function ActivityView({ shown }: { shown: boolean }) {
  const [agent, setAgent] = useState<string | undefined>(undefined)
  const [widget, setWidget] = useState<string | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<CallRow | undefined>(undefined)
  const filter = useMemo<CallFilter>(() => ({ ...(agent !== undefined && { agent }), ...(widget !== undefined && { widget }), ...(failed && { failed }) }), [agent, widget, failed])
  const [{ value: activity, error }, refresh] = useActivity(filter, shown && open === undefined)
  const list = useRef<HTMLDivElement>(null)
  const lastOpen = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (open !== undefined) { lastOpen.current = open.id; return }
    if (lastOpen.current === undefined) return
    const rows = list.current?.querySelectorAll<HTMLElement>('[data-brne=call]') ?? []
    const row = [...rows].find((one) => one.dataset.id === lastOpen.current)
    ;(row ?? list.current)?.focus()
    lastOpen.current = undefined
  }, [open])
  const now = Date.now()
  const isFiltered = Object.keys(filter).length > 0

  function showAll(): void {
    setAgent(undefined)
    setWidget(undefined)
    setFailed(false)
  }

  return (
    <div className="brnem-activity" data-brne="activity" data-open={open === undefined ? 'false' : 'true'}>
      {open === undefined ? null : <CallDetail key={open.id} row={open} shown={shown} now={now} onBack={() => { setOpen(undefined) }} />}
      <div className="brnem-activity-list">
        {activity === undefined || (activity.recorded === 0 && !isFiltered) ? null : (
          <div className="brnem-call-filters" role="group" aria-label="Filters" data-brne="call-filters">
            <NameFilter label="Agent" every="All agents" names={activity.agents} name={agent} onName={setAgent} />
            <NameFilter label="Widget" every="All widgets" names={activity.widgets} name={widget} onName={setWidget} />
            <Toggle label="Only errors" pressed={failed} onPressedChange={setFailed} className="h-8" />
          </div>
        )}
        <div ref={list} className="brnem-list" tabIndex={0} role="region" aria-label="Calls" data-brne="call-list">
          <CallListView activity={activity} error={error} now={now} onShowAll={showAll}
            onOpen={(id) => { setOpen(activity?.calls.find((call) => call.id === id)) }} />
        </div>
        {activity === undefined ? null : <RecordingFoot activity={activity} refresh={refresh} />}
      </div>
    </div>
  )
}
