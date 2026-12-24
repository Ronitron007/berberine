import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Switch } from '../ui/switch.tsx'
import { RecordingAnswerSchema, type Activity } from './activity-schema.ts'
import { CallError, useAnswerUntilRefresh, useSwitchCall } from './settings.tsx'

function ConfirmClear({ recorded, eventsFolder, busy, onClear, onKeep }: { recorded: number, eventsFolder: string, busy: boolean, onClear: () => void, onKeep: () => void }) {
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => { keep.current?.focus() }, [])
  function escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    onKeep()
  }
  return (
    <div className="brnem-confirm" role="alertdialog" aria-label="Clear the recorded calls" onKeyDown={escape} data-brne="calls-clear-confirm">
      <span className="text-foreground">
        Delete {recorded === 1 ? 'the recorded call' : `all ${recorded.toLocaleString()} recorded calls`}? You can not undo this.
      </span>
      <span className="brnem-recording-note" data-brne="events-stay">The list of when widgets open and change stays. It is in <span className="brnem-recording-folder">{eventsFolder}</span></span>
      <span className="flex justify-end gap-2">
        <Button ref={keep} variant="outline" size="xs" disabled={busy} onClick={onKeep} data-brne="calls-clear-cancel">Cancel</Button>
        <Button variant="destructive" size="xs" disabled={busy} onClick={onClear} data-brne="calls-clear-confirm-button">{busy ? 'Deleting…' : 'Delete'}</Button>
      </span>
    </div>
  )
}

export function RecordingFoot({ activity, refresh }: { activity: Activity, refresh: () => void }) {
  const control = useSwitchCall()
  const [answered, keepAnswer] = useAnswerUntilRefresh<boolean>(activity)
  const [pending, setPending] = useState<boolean | undefined>(undefined)
  const [asking, setAsking] = useState(false)
  const { on, problem } = activity.recording
  const row = useRef<HTMLDivElement>(null)
  const hasAsked = useRef(false)
  useEffect(() => {
    if (!asking && hasAsked.current) row.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    hasAsked.current = asking
  }, [asking])

  async function record(next: boolean): Promise<void> {
    setPending(next)
    const answer = RecordingAnswerSchema.safeParse(await control.run('setTraceCalls', { on: next }))
    setPending(undefined)
    if (answer.success) keepAnswer(answer.data.on)
    refresh()
  }

  async function clear(): Promise<void> {
    await control.run('clearCalls', {})
    setAsking(false)
    refresh()
  }

  return (
    <div className="brnem-recording" data-brne="recording" data-done={String(control.done)}>
      {problem === undefined ? null : <div className="brnem-callout" data-tone="error" role="alert" data-brne="recording-problem">{problem.message}</div>}
      {asking ? <ConfirmClear recorded={activity.recorded} eventsFolder={activity.eventsFolder} busy={control.busy} onClear={() => { void clear() }} onKeep={() => { setAsking(false) }} /> : (
        <div ref={row} className="brnem-recording-row">
          <label className="brnem-recording-text" htmlFor="record-calls">
            <span>Record calls</span>
            <span className="brnem-recording-note">Calls can hold private text. This also records when widgets open and change, with no text. Kept on this computer.</span>
          </label>
          <Button variant="ghost" size="xs" disabled={control.busy || activity.recorded === 0} onClick={() => { setAsking(true) }} data-brne="calls-clear"><Trash2 />Clear</Button>
          <Switch id="record-calls" checked={pending ?? answered ?? on} disabled={control.busy || problem !== undefined} onCheckedChange={(next) => { void record(next) }} data-brne="record-calls" />
        </div>
      )}
      <CallError message={control.error} />
    </div>
  )
}
