import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { useClock, usePoll } from '../main-widget/connect.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import { ConnectAppSchema, CustomAgentsPartSchema } from '../main-widget/schema.ts'
import { CallError } from '../main-widget/settings.tsx'
import { ConnectStep, DoneStep, PickStep, pickedName, TryStep, WelcomeStep, type ConnectData, type MadeWidget, type PickedAgent } from './steps.tsx'

export const STEPS = ['welcome', 'pick', 'connect', 'try', 'done'] as const
export type StepName = typeof STEPS[number]

const STEP_TITLES: Record<StepName, string> = { welcome: 'Welcome', pick: 'Choose your chat app', connect: 'Connect', try: 'More ideas', done: 'Done' }

const WidgetsSchema = z.object({ widgets: z.array(z.object({ slug: z.string(), title: z.string().optional() })) })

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

function connectData(answer: unknown): ConnectData {
  const { apps, custom } = (answer ?? {}) as { apps?: unknown, custom?: unknown }
  const parsedApps = z.array(ConnectAppSchema).safeParse(apps)
  const parsedCustom = CustomAgentsPartSchema.safeParse(custom)
  return { apps: parsedApps.success ? parsedApps.data : undefined, custom: parsedCustom.success ? parsedCustom.data : undefined, base: { apps, custom } }
}

function StepDots({ step }: { step: StepName }) {
  const index = STEPS.indexOf(step)
  return (
    <ol className="brnes-dots" aria-label={`Step ${String(index + 1)} of ${String(STEPS.length)}: ${STEP_TITLES[step]}`} data-brne="setup-dots">
      {STEPS.map((name, at) => <li key={name} className="brnes-dot" data-state={at === index ? 'current' : at < index ? 'done' : 'todo'} title={STEP_TITLES[name]} />)}
    </ol>
  )
}

function useFirstRunRecord(step: StepName, sendAtHide: (name: string, args: Record<string, unknown>) => void, close: () => void) {
  const call = useCall()
  const [refused, setRefused] = useState<string | undefined>(undefined)
  const ended = useRef(false)
  const shown = useRef(step)
  useEffect(() => { shown.current = step }, [step])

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
  return { skip, refused }
}

function useNewWidget(step: StepName, widgetList: readonly MadeWidget[] | undefined, onMade: (widget: MadeWidget) => void): () => void {
  const baseline = useRef<ReadonlySet<string> | undefined>(undefined)
  if (baseline.current === undefined && widgetList !== undefined) baseline.current = new Set(widgetList.map((item) => item.slug))
  useEffect(() => {
    if (step !== 'connect' && step !== 'try') return
    const fresh = widgetList?.find((item) => baseline.current?.has(item.slug) === false)
    if (fresh !== undefined) onMade(fresh)
  }, [step, widgetList, onMade])
  return () => { if (widgetList !== undefined) baseline.current = new Set(widgetList.map((item) => item.slug)) }
}

export function SetupWizard({ changes, sendAtHide, close }: { changes: number, sendAtHide: (name: string, args: Record<string, unknown>) => void, close: () => void }) {
  const [step, setStep] = useState<StepName>('welcome')
  const [picked, setPicked] = useState<PickedAgent | undefined>(undefined)
  const [made, setMade] = useState<MadeWidget | undefined>(undefined)
  const { skip, refused } = useFirstRunRecord(step, sendAtHide, close)

  const connect = useMainQuery('connectApps', changes)
  const widgets = useMainQuery('widgets', changes)
  usePoll(step === 'pick' || step === 'connect' || step === 'try', connect.refresh)
  const now = useClock(1_000)
  const data = connectData(connect.data)
  const parsedWidgets = WidgetsSchema.safeParse(widgets.data)
  const widgetList = parsedWidgets.success ? parsedWidgets.data.widgets.map((item) => ({ slug: item.slug, title: item.title ?? item.slug })) : undefined

  const onMade = useCallback((widget: MadeWidget) => { setMade(widget); setStep('done') }, [])
  const markWidgets = useNewWidget(step, widgetList, onMade)
  const pickAgent = (agent: PickedAgent): void => {
    markWidgets()
    setPicked(agent)
    setStep('connect')
  }

  const goTry = useCallback(() => { setStep('try') }, [])
  const goDone = useCallback(() => { setStep('done') }, [])
  const back = (): void => { setStep(STEPS[Math.max(0, STEPS.indexOf(step) - 1)] ?? 'welcome') }

  let body
  if (step === 'welcome') body = <WelcomeStep onNext={() => { setStep('pick') }} />
  else if (step === 'pick' || picked === undefined) body = <PickStep apps={data.apps} custom={data.custom} onPick={pickAgent} refresh={connect.refresh} onLater={() => { void skip() }} />
  else if (step === 'connect') {
    body = <ConnectStep key={`${picked.kind}:${picked.id ?? ''}`} picked={picked} data={data} now={now} refresh={connect.refresh}
      onKept={(id) => { setPicked({ kind: 'custom', id }) }} onTry={goTry} onMade={goDone} onRepick={() => { setStep('pick') }} />
  } else if (step === 'try') body = <TryStep agentName={pickedName(picked, data.apps, data.custom)} onNext={goDone} />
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
