import { useState } from 'react'
import { Activity } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { AdapterCheckSchema, type AdapterCheck } from './schema.ts'
import { CallError, useAnswerUntilRefresh } from './settings.tsx'

export const CHECK_HINT_MS = 60_000

export function waitedLong(since: number | undefined, now: number): boolean {
  return since === undefined || now - since >= CHECK_HINT_MS
}

const CHECK_ANSWER_SCHEMA = z.object({ check: AdapterCheckSchema })

const CHECK_LEAD = 'No call yet. Do the step above. If the agent still does not call, check the connection.'

export function AdapterCheckView({ appId, check: last, base, refresh, lead = CHECK_LEAD }: { appId: string, check: AdapterCheck | undefined, base: unknown, refresh: () => void, lead?: string }) {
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
      <span className="text-[11px] text-muted-foreground">{lead}</span>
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
