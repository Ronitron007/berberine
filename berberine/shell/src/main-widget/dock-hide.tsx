import { useState } from 'react'
import { z } from 'zod'
import { Switch } from '../ui/switch.tsx'
import { DockHideAnswerSchema, DockHideSchema } from './schema.ts'
import { CallError, SectionProblem, useAnswerUntilRefresh, useSwitchCall } from './settings.tsx'

const TITLE = 'Automatically hide the dock'

export function DockHideRow({ dock, refresh }: { dock: unknown, refresh: () => void }) {
  const control = useSwitchCall()
  const [pending, setPending] = useState<boolean | undefined>(undefined)
  const [answered, keep] = useAnswerUntilRefresh<z.infer<typeof DockHideSchema>>(dock)
  if (dock === null || dock === undefined) return null
  const parsed = DockHideAnswerSchema.safeParse(dock)
  if (!parsed.success) return <SectionProblem text="The page can not read the setting of the dock." />
  if (!parsed.data.ok) return <SectionProblem text={parsed.data.message} />
  async function turn(hide: boolean): Promise<void> {
    setPending(hide)
    const answer = DockHideSchema.safeParse(await control.run('setDockHide', { hide }))
    if (answer.success) keep(answer.data)
    setPending(undefined)
    refresh()
  }
  return (
    <>
      <div className="brnem-setting-row" data-brne="dock-hide" data-done={String(control.done)}>
        <span className="flex min-w-0 flex-col">
          <span className="font-medium text-foreground">{TITLE}</span>
          <span className="text-[11px] text-muted-foreground">It shows when the pointer is at the right edge of the screen.</span>
        </span>
        <Switch checked={pending ?? answered?.hide ?? parsed.data.hide} disabled={control.busy} aria-label={TITLE}
          onCheckedChange={(next) => { void turn(next) }} data-brne="dock-hide-switch" />
      </div>
      {answered?.applied === false
        ? <p className="brnem-section-note" data-brne="dock-hide-note">Saved. The dock changes at the next start.</p>
        : null}
      <CallError message={control.error} />
    </>
  )
}
