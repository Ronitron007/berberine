/**
 * The section Kit matching of the Settings tab (spec `kit_matching`, S10): the switches Ask first and Scan at install.
 * A switch calls `setKitMatching` of main with its own key, shows the answer at once, and then runs `refresh`. A file
 * with no key shows "Not set". Both rows stay in place, and both switches are disabled while a call runs (`moving_target`).
 * The newest press owns the view (`late_result`): the answer of an older call changes nothing, not the wait, not the error,
 * not the value. A read of the settings that was asked before the newest answer can come after it, so the view keeps the
 * newest answer until a read agrees with it, or until each refresh of this view has had its read.
 * @module @berberine/shell/main-widget/kit-matching
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useCall } from '@berberine/widget-kit'
import { z } from 'zod'
import { Switch } from '../ui/switch.tsx'
import { KitMatchingAnswerSchema, KitMatchingSchema, type KitMatching } from './schema.ts'
import { CallError, Loading, Section, SectionProblem } from './settings.tsx'

type SwitchKey = 'askFirst' | 'scanAtInstall'

const ROWS: { key: SwitchKey, title: string, goal: string }[] = [
  { key: 'askFirst', title: 'Ask first', goal: 'On: a page template asks for a brief of the controls first, and the guide lists the part names only. Off: the guide hides the parts list.' },
  { key: 'scanAtInstall', title: 'Scan at install', goal: 'On: an install or reload checks the page for controls that a kit part already gives, and lists them as hints. Off: no hints.' },
]

const agrees = (a: KitMatching, b: KitMatching) => a.set === b.set && a.askFirst === b.askFirst && a.scanAtInstall === b.scanAtInstall && a.error === b.error

/** Kit matching: one switch for each of `askFirst` and `scanAtInstall` (`kit_matching.settings`). */
export function KitMatchingView({ kitMatching, refresh }: { kitMatching: unknown, refresh: () => void }) {
  const call = useCall()
  const [write, setWrite] = useState<{ busy: boolean, error: string | undefined, done: number }>({ busy: false, error: undefined, done: 0 })
  const [kept, setKept] = useState<{ base: unknown, value: KitMatching } | undefined>(undefined)
  const [pending, setPending] = useState<Partial<Record<SwitchKey, boolean>>>({})
  const latest = useRef(0)
  /** The refreshes of this view whose read of the settings has not come yet. */
  const owed = useRef(0)
  const read = useRef<unknown>(kitMatching)
  read.current = kitMatching
  useEffect(() => {
    const data = KitMatchingSchema.safeParse(kitMatching)
    if (kept === undefined || kept.base === kitMatching) return
    owed.current = data.success && agrees(kept.value, data.data) ? 0 : Math.max(0, owed.current - 1)
  }, [kitMatching, kept])
  const extra = { 'data-done': String(write.done), 'data-busy': write.busy ? 'true' : 'false' }
  const section = (children: ReactNode) => <Section title="Kit matching" dw="settings-kit-matching" extra={extra}>{children}</Section>
  if (kitMatching === null || kitMatching === undefined) return section(<Loading />)
  const parsed = KitMatchingAnswerSchema.safeParse(kitMatching)
  if (!parsed.success) return section(<SectionProblem text={`The host gave kit matching in a shape that the page can not read: ${z.prettifyError(parsed.error)}`} />)
  if (!parsed.data.ok) return section(<SectionProblem text={parsed.data.message} />)
  const shown = kept !== undefined && !agrees(kept.value, parsed.data) && (kept.base === kitMatching || owed.current > 0) ? kept.value : parsed.data
  async function turn(key: SwitchKey, on: boolean): Promise<void> {
    latest.current += 1
    const mine = latest.current
    setPending((now) => ({ ...now, [key]: on }))
    setWrite((now) => ({ ...now, busy: true, error: undefined }))
    const answer = await call('setKitMatching', { [key]: on })
    // A newer press owns the view now: this answer is old, and it changes nothing.
    if (mine !== latest.current) return
    setPending({})
    setWrite((now) => ({ busy: false, error: answer.ok ? undefined : answer.message, done: now.done + 1 }))
    const next = answer.ok ? KitMatchingSchema.safeParse(answer.result) : undefined
    if (next?.success) setKept({ base: read.current, value: next.data })
    owed.current += 1
    refresh()
  }
  const disabled = write.busy || shown.error !== undefined
  return section(
    <>
      <p className="brnem-section-note">
        With no key in the settings file, agents get the guide and the templates as before. The first switch that you change writes both keys, and the other switch goes off. The next tool call reads the change.
        {shown.set ? null : <> <span className="brnem-kind" data-brne="kit-matching-not-set">Not set</span></>}
      </p>
      {shown.error === undefined ? null : (
        <div className="brnem-callout" data-tone="error" role="alert" data-brne="kit-matching-error">
          <strong>The settings file does not parse.</strong> {shown.error} The switches do not change it. Both stay off until you fix or remove the file.
        </div>
      )}
      <ul className="brnem-settings-list">
        {ROWS.map(({ key, title, goal }) => (
          <li key={key} className="brnem-setting-row" data-brne="kit-matching-row" data-switch={key}>
            <span className="flex min-w-0 flex-col">
              <span className="text-[12px] font-medium text-foreground">{title}</span>
              <span className="text-[11px] text-muted-foreground">{goal}</span>
            </span>
            <Switch checked={pending[key] ?? shown[key] ?? false} disabled={disabled} aria-label={title}
              onCheckedChange={(on) => { void turn(key, on) }} data-brne="kit-matching-switch" data-switch={key} />
          </li>
        ))}
      </ul>
      <CallError message={write.error} />
    </>,
  )
}
