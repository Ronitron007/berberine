/**
 * The help of a row that waits for the first call of its agent (`first_run.connect.check`): the step that the agent needs
 * after the add, and after {@link CHECK_HINT_MS} the hint, the button Check the connection, and the result of the last
 * check. The rows of the named agents, the rows of the custom agents, and the step Connect of the setup wizard
 * (`first_run.wizard.steps`) each show this part.
 * @module @berberine/shell/main-widget/wait-check
 */
import { useState } from 'react'
import { Activity } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { AdapterCheckSchema, type AdapterCheck } from './schema.ts'
import { CallError, useAnswerUntilRefresh } from './settings.tsx'

/** first_run.connect.check: a row that waits this long shows the hint, the button Check the connection, and the last check. */
export const CHECK_HINT_MS = 60_000

/**
 * True when the row waited for the first call for {@link CHECK_HINT_MS} or more since `since`. A row with no start of
 * its wait in this host run (`since` undefined) has waited since before the host started, so it counts as a long wait.
 */
export function waitedLong(since: number | undefined, now: number): boolean {
  return since === undefined || now - since >= CHECK_HINT_MS
}

const CHECK_ANSWER_SCHEMA = z.object({ check: AdapterCheckSchema })

/**
 * The button Check the connection and the result of the last check. The check answers at once, and the row reads its end
 * in the next answer of the query. `base` is that answer: the started check shows until the next answer.
 */
export function AdapterCheckView({ appId, check: last, base, refresh }: { appId: string, check: AdapterCheck | undefined, base: unknown, refresh: () => void }) {
  const call = useCall()
  const [started, keep] = useAnswerUntilRefresh<AdapterCheck>(base)
  const [calling, setCalling] = useState(false)
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const check = started ?? last
  const running = calling || check?.state === 'running'
  async function press(): Promise<void> {
    setCalling(true)
    setRefused(undefined)
    const answer = await call('checkAdapter', {})
    setCalling(false)
    if (answer.ok) {
      const parsed = CHECK_ANSWER_SCHEMA.safeParse(answer.result)
      if (parsed.success) keep(parsed.data.check)
    } else {
      setRefused(answer.message)
    }
    refresh()
  }
  const result = check?.state === 'done' ? check.result : undefined
  return (
    <div className="flex flex-col gap-1.5" data-brne="connect-check" data-check={running ? 'running' : result === undefined ? 'none' : result.ok ? 'ok' : result.code}>
      <span className="text-[11px] text-muted-foreground">No call yet. Do the step above. If the agent still does not call, check the connection.</span>
      <span className="flex items-center gap-2">
        <Button variant="outline" size="xs" disabled={running} onClick={() => { void press() }} data-brne="check-adapter" data-app={appId}>
          <Activity />{running ? 'Checking…' : 'Check the connection'}
        </Button>
        {result?.ok === true ? <span className="text-[11px] text-muted-foreground" data-brne="check-ok">The adapter answered. The agent has not called yet.</span> : null}
      </span>
      {result === undefined || result.ok ? null : (
        <div className="brnem-callout" data-tone="error" role="alert" data-brne="check-error" data-code={result.code}>
          <strong>The check failed</strong> with <code className="font-mono">{result.code}</code>. {result.message}
        </div>
      )}
      <CallError message={refused} />
    </div>
  )
}

/**
 * The help of a row that waits: `hint`, the step that the agent needs after the add, and after a long wait the check.
 * `since` is the start of the wait, `now` the clock of the page, and `check` the last check of the host.
 */
export function WaitingHelp({ appId, hint, since, now, check, base, refresh }: {
  appId: string, hint: string, since: number | undefined, now: number, check: AdapterCheck | undefined, base: unknown, refresh: () => void
}) {
  return (
    <>
      <span className="text-[11px] text-muted-foreground" data-brne="connect-after-add">{hint}</span>
      {waitedLong(since, now) ? <AdapterCheckView appId={appId} check={check} base={base} refresh={refresh} /> : null}
    </>
  )
}
