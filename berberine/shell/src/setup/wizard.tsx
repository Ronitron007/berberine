/**
 * The setup wizard (`first_run.wizard`): the page of the setup window. It shows one step at a time with a row of dots,
 * and Back and Skip setup under each step except Done (`first_run.wizard.steps`). It reads the queries `connectApps`
 * and `widgets` of main, and writes the record of the first run through `finishFirstRun` of main
 * (`first_run.wizard.first_start`): `done` when the step Done shows, `skipped` at Skip setup or at the hide of the page
 * before the end. main keeps a record that exists when the write is `skipped`, so a wizard that the operator opens
 * again changes the record only at Done.
 * @module @berberine/shell/setup/wizard
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from '../main-widget/call.tsx'
import { useClock, usePoll } from '../main-widget/connect.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import { ConnectAppSchema, CustomAgentsPartSchema } from '../main-widget/schema.ts'
import { CallError } from '../main-widget/settings.tsx'
import { ConnectStep, DoneStep, PickStep, pickedName, TryStep, WelcomeStep, type ConnectData, type MadeWidget, type PickedAgent } from './steps.tsx'

/** The steps in their order. They are `FIRST_RUN_STEPS` of `@berberine/widget-main`. */
export const STEPS = ['welcome', 'pick', 'connect', 'try', 'done'] as const
export type StepName = typeof STEPS[number]

const STEP_TITLES: Record<StepName, string> = { welcome: 'Welcome', pick: 'Pick your agent', connect: 'Connect', try: 'Try it', done: 'Done' }

const WidgetsSchema = z.object({ widgets: z.array(z.object({ slug: z.string(), title: z.string().optional() })) })

/**
 * The answer of one query of main. It reads at the mount and again each time `changes` grows (a `data` frame of the
 * stream of main). `refresh` reads again now. An answer that arrives after a newer read started is dropped.
 */
function useMainQuery(name: string, changes: number): { data: unknown, refresh: () => void } {
  const call = useCall()
  const [data, setData] = useState<unknown>(null)
  const latest = useRef(0)
  const refresh = useCallback(() => {
    latest.current += 1
    const ticket = latest.current
    void call(name, {}).then((answer) => { if (answer.ok && ticket === latest.current) setData(answer.result) })
  }, [call, name])
  useEffect(() => { refresh() }, [refresh, changes])
  return { data, refresh }
}

/** The parts of the answer of `connectApps`. A part that does not parse is undefined, and its step shows it loading. */
function connectData(answer: unknown): ConnectData {
  const { apps, custom } = (answer ?? {}) as { apps?: unknown, custom?: unknown }
  const parsedApps = z.array(ConnectAppSchema).safeParse(apps)
  const parsedCustom = CustomAgentsPartSchema.safeParse(custom)
  return { apps: parsedApps.success ? parsedApps.data : undefined, custom: parsedCustom.success ? parsedCustom.data : undefined, base: { apps, custom } }
}

/** The row of dots: one for each step. */
function StepDots({ step }: { step: StepName }) {
  const index = STEPS.indexOf(step)
  return (
    <ol className="brnes-dots" aria-label={`Step ${String(index + 1)} of ${String(STEPS.length)}: ${STEP_TITLES[step]}`} data-brne="setup-dots">
      {STEPS.map((name, at) => <li key={name} className="brnes-dot" data-state={at === index ? 'current' : at < index ? 'done' : 'todo'} title={STEP_TITLES[name]} />)}
    </ol>
  )
}

/**
 * The wizard. `changes` grows at each `data` frame of the stream of main. `sendAtHide` sends a call that outlives the
 * page, and `close` closes the window: `setup.tsx` gives the channel and `window.close`, a spec gives stubs.
 */
export function SetupWizard({ changes, sendAtHide, close }: { changes: number, sendAtHide: (name: string, args: Record<string, unknown>) => void, close: () => void }) {
  const call = useCall()
  const [step, setStep] = useState<StepName>('welcome')
  const [picked, setPicked] = useState<PickedAgent | undefined>(undefined)
  const [made, setMade] = useState<MadeWidget | undefined>(undefined)
  const [refused, setRefused] = useState<string | undefined>(undefined)
  /** True after a write of the record, so the hide of the page writes nothing more. */
  const ended = useRef(false)
  const shown = useRef(step)
  useEffect(() => { shown.current = step }, [step])

  const connect = useMainQuery('connectApps', changes)
  const widgets = useMainQuery('widgets', changes)
  usePoll(step === 'pick' || step === 'connect', connect.refresh)
  const now = useClock(1_000)
  const data = connectData(connect.data)
  const parsedWidgets = WidgetsSchema.safeParse(widgets.data)
  const widgetList = parsedWidgets.success ? parsedWidgets.data.widgets.map((item) => ({ slug: item.slug, title: item.title ?? item.slug })) : undefined

  useEffect(() => {
    if (step !== 'done' || ended.current) return
    ended.current = true
    void call('finishFirstRun', { status: 'done', step: 'done' }).then((answer) => { if (!answer.ok) setRefused(answer.message) })
  }, [step, call])

  useEffect(() => {
    const hide = (): void => {
      if (ended.current) return
      ended.current = true
      sendAtHide('finishFirstRun', { status: 'skipped', step: shown.current })
    }
    window.addEventListener('pagehide', hide)
    return () => { window.removeEventListener('pagehide', hide) }
  }, [sendAtHide])

  async function skip(): Promise<void> {
    setRefused(undefined)
    ended.current = true
    const answer = await call('finishFirstRun', { status: 'skipped', step })
    if (answer.ok) close()
    else {
      ended.current = false
      setRefused(answer.message)
    }
  }

  const goTry = useCallback(() => { setStep('try') }, [])
  const onMade = useCallback((widget: MadeWidget) => { setMade(widget); setStep('done') }, [])
  const goDone = useCallback(() => { setStep('done') }, [])
  const back = (): void => { setStep(STEPS[Math.max(0, STEPS.indexOf(step) - 1)] ?? 'welcome') }

  let body
  if (step === 'welcome') body = <WelcomeStep onNext={() => { setStep('pick') }} />
  else if (step === 'pick' || picked === undefined) body = <PickStep apps={data.apps} custom={data.custom} onPick={(agent) => { setPicked(agent); setStep('connect') }} />
  else if (step === 'connect') {
    body = <ConnectStep key={`${picked.kind}:${picked.id ?? ''}`} picked={picked} data={data} now={now} refresh={connect.refresh}
      onKept={(id) => { setPicked({ kind: 'custom', id }) }} onNext={goTry} onRepick={() => { setStep('pick') }} />
  } else if (step === 'try') body = <TryStep agentName={pickedName(picked, data.apps, data.custom)} widgets={widgetList} onMade={onMade} onNext={goDone} />
  else body = <DoneStep made={made} onFinish={close} />

  return (
    <div className="brnes-page" data-brne="setup" data-step={step}>
      <header className="brnes-head">
        <span className="brnes-brand"><DoseMark className="size-5" /><strong className="font-brand">berberine</strong><span className="brnes-brand-sub">Setup</span></span>
        <StepDots step={step} />
      </header>
      <main className="brnes-card">{body}</main>
      <footer className="brnes-foot">
        {step === 'done' ? <span /> : <Button variant="ghost" size="sm" onClick={back} disabled={step === 'welcome'} data-brne="setup-back"><ArrowLeft />Back</Button>}
        <CallError message={refused} />
        {step === 'done' ? null : <Button variant="ghost" size="sm" onClick={() => { void skip() }} data-brne="setup-skip">Skip setup</Button>}
      </footer>
    </div>
  )
}
