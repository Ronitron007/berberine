import { useCallback, useEffect, useRef, useState } from 'react'
import { useCall, useChangeCount, usePageVisible } from '@berberine/widget-kit'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Switch } from '../ui/switch.tsx'
import { CallError, Loading, Section, SectionProblem, useSwitchCall } from './settings.tsx'
import { useTabShown } from './tab-shown.ts'

const UsageSchema = z.object({ isAvailable: z.boolean(), on: z.boolean(), needsNotice: z.boolean(), isDeleting: z.boolean(), problem: z.string().optional() })
const SentSchema = z.object({ last: z.object({ at: z.number(), lines: z.number(), text: z.string() }).optional() })
type Usage = z.output<typeof UsageSchema>
type Sent = z.output<typeof SentSchema>

const USAGE_EVENT = 'brnem-usage'

export const USAGE_TEXT = 'berberine sends how it works: which features run, when, and what fails. It never sends your words, or the names and contents of your widgets.'

function tellAll(usage: Usage): void {
  window.dispatchEvent(new CustomEvent<Usage>(USAGE_EVENT, { detail: usage }))
}

function useUsage(isShown: boolean) {
  const call = useCall()
  const control = useSwitchCall()
  const [usage, setUsage] = useState<Usage | undefined>(undefined)
  const [readError, setReadError] = useState<string | undefined>(undefined)

  const changes = useChangeCount()
  const untilRead = usage === undefined ? changes : 0

  const read = useCallback(async () => {
    const answer = await call('usage', {})
    const parsed = UsageSchema.safeParse(answer.ok ? answer.result : undefined)
    if (parsed.success) tellAll(parsed.data)
    setReadError(parsed.success ? undefined : answer.ok ? 'The host gave an answer that the page can not read.' : answer.message)
  }, [call])

  useEffect(() => {
    const take = (event: Event): void => { setUsage((event as CustomEvent<Usage>).detail) }
    window.addEventListener(USAGE_EVENT, take)
    return () => { window.removeEventListener(USAGE_EVENT, take) }
  }, [])

  useEffect(() => { if (isShown) void read() }, [read, isShown, untilRead])

  async function change(name: 'setUsage' | 'usageNotice', args: Record<string, unknown>): Promise<boolean> {
    const parsed = UsageSchema.safeParse(await control.run(name, args))
    if (parsed.success) tellAll(parsed.data)
    else await read()
    return parsed.success
  }
  return { usage, readError, busy: control.busy, error: control.error, done: control.done, change }
}

type UsageControl = ReturnType<typeof useUsage>

function useNoticeShown({ usage, change }: UsageControl, isShown: boolean): void {
  const isDue = isShown && usage?.isAvailable === true && usage.needsNotice
  const latestChange = useRef(change)
  useEffect(() => { latestChange.current = change })
  useEffect(() => { if (isDue) void latestChange.current('usageNotice', { did: 'shown' }) }, [isDue])
}

function UsageSwitch({ control, usage }: { control: UsageControl, usage: Usage }) {
  return (
    <label className="brnem-usage-switch">
      <span>Send usage data</span>
      <Switch checked={usage.on} disabled={control.busy} aria-label="Send usage data" onCheckedChange={(on) => { void control.change('setUsage', { on }) }} data-brne="usage-switch" />
    </label>
  )
}

export function UsageNotice() {
  const isShown = usePageVisible()
  const control = useUsage(isShown)
  const { usage, error } = control
  const [isOpen, setIsOpen] = useState(false)
  useNoticeShown(control, isShown)
  if (usage?.needsNotice === true && !isOpen) setIsOpen(true)
  if (!isOpen || usage === undefined) return null
  async function close(): Promise<void> {
    if (await control.change('usageNotice', { did: 'read' })) setIsOpen(false)
  }
  return (
    <section className="brnem-usage-notice" aria-label="Usage data" data-brne="usage-notice">
      <p>{USAGE_TEXT}</p>
      <div className="brnem-usage-row">
        <UsageSwitch control={control} usage={usage} />
        <Button variant="outline" size="xs" disabled={control.busy} onClick={() => { void close() }} data-brne="usage-notice-close">Got it</Button>
      </div>
      <CallError message={error} />
    </section>
  )
}

export function WelcomeUsage() {
  const isShown = usePageVisible()
  const control = useUsage(isShown)
  useNoticeShown(control, isShown)
  if (control.usage?.isAvailable !== true) return null
  return (
    <div className="brnes-usage" data-brne="setup-usage">
      <p>{USAGE_TEXT}</p>
      <UsageSwitch control={control} usage={control.usage} />
      <CallError message={control.error} />
    </div>
  )
}

function SentBatch({ sent }: { sent: Sent }) {
  if (sent.last === undefined) return <p className="brnem-section-note" data-brne="usage-sent-none">berberine sent nothing yet.</p>
  const { at, lines, text } = sent.last
  return (
    <div className="brnem-usage-sent" data-brne="usage-sent">
      <span className="brnem-section-note">The last batch, exactly as it left at {new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. Lines: {lines}</span>
      <pre tabIndex={0}>{text}</pre>
    </div>
  )
}

function ShowSent() {
  const read = useSwitchCall()
  const [sent, setSent] = useState<Sent | undefined>(undefined)
  async function toggle(): Promise<void> {
    if (sent !== undefined) {
      setSent(undefined)
      return
    }
    const parsed = SentSchema.safeParse(await read.run('usageSent', {}))
    if (parsed.success) setSent(parsed.data)
  }
  return (
    <>
      <Button variant="outline" size="xs" className="self-start" disabled={read.busy} aria-expanded={sent !== undefined} onClick={() => { void toggle() }} data-brne="usage-show-sent">
        {sent === undefined ? 'Show what was sent' : 'Hide what was sent'}
      </Button>
      {sent === undefined ? null : <SentBatch sent={sent} />}
      <CallError message={read.error} />
    </>
  )
}

function UsageBody({ control }: { control: UsageControl }) {
  const { usage, readError } = control
  if (readError !== undefined) return <SectionProblem text={readError} />
  if (usage === undefined) return <Loading />
  if (usage.problem !== undefined) return <SectionProblem text={usage.problem} />
  if (!usage.isAvailable) return <p className="brnem-section-note" data-brne="usage-unavailable">This copy of berberine sends nothing.</p>
  return (
    <>
      <p className="brnem-section-note">{USAGE_TEXT}</p>
      <UsageSwitch control={control} usage={usage} />
      {usage.on ? <ShowSent /> : (
        <p className="brnem-section-note" data-brne="usage-off">
          {usage.isDeleting ? 'berberine sends nothing more. It deletes what it sent as soon as this Mac is online.' : 'berberine sends nothing. What it sent before is deleted.'}
        </p>
      )}
      <CallError message={control.error} />
    </>
  )
}

export function UsageView() {
  const isTabShown = useTabShown()
  const control = useUsage(usePageVisible() && isTabShown)
  return (
    <Section title="Usage data" dw="settings-usage" extra={{ 'data-done': String(control.done), 'data-busy': control.busy ? 'true' : 'false' }}>
      <UsageBody control={control} />
    </Section>
  )
}
