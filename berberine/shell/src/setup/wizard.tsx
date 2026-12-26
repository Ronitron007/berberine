import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { useClock, usePoll } from '../main-widget/connect.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import { ConnectAppSchema, CustomAgentsPartSchema } from '../main-widget/schema.ts'
import { CallError } from '../main-widget/settings.tsx'
import { AskStep, WidgetsStep } from './ask-steps.tsx'
import { ConnectStep } from './connect-step.tsx'
import { otherConnected, pickedApp, pickedConnected, pickedName, type ConnectData, type PickedAgent } from './picked.ts'
import { STARTER_WIDGETS, type StarterId } from './request.ts'
import { DoneStep, PickStep, WelcomeStep } from './steps.tsx'

export const STEPS = ['welcome', 'pick', 'connect', 'widgets', 'ask', 'done'] as const
export type StepName = typeof STEPS[number]

const STEP_TITLES: Record<StepName, string> = { welcome: 'Welcome', pick: 'Choose your chat app', connect: 'Connect', widgets: 'Pick widgets', ask: 'Ask your chat app', done: 'Done' }

const WidgetsSchema = z.object({ widgets: z.array(z.object({ slug: z.string() })) })

const HEARD_TRIES = 4
const HEARD_WAIT_MS = 1_000

function useMainQuery(name: string, changes: number): { data: unknown, refresh: () => Promise<unknown> } {
  const call = useCall()
  const [data, setData] = useState<unknown>(null)
  const latest = useRef(0)
  const refresh = useCallback(async () => {
    latest.current += 1
    const ticket = latest.current
    const answer = await call(name, {})
    if (!answer.ok) return undefined
    if (ticket === latest.current) setData(answer.result)
    return answer.result
  }, [call, name])
  useEffect(() => { void refresh() }, [refresh, changes])
  return { data, refresh }
}

function connectData(answer: unknown): ConnectData {
  const { apps, custom } = (answer ?? {}) as { apps?: unknown, custom?: unknown }
  const parsedApps = z.array(ConnectAppSchema).safeParse(apps)
  const parsedCustom = CustomAgentsPartSchema.safeParse(custom)
  return { apps: parsedApps.success ? parsedApps.data : undefined, custom: parsedCustom.success ? parsedCustom.data : undefined, base: { apps, custom } }
}

function StepDots({ step, steps }: { step: StepName, steps: readonly StepName[] }) {
  const index = steps.indexOf(step)
  return (
    <ol className="brnes-dots" aria-label={`Step ${String(index + 1)} of ${String(steps.length)}: ${STEP_TITLES[step]}`} data-brne="setup-dots">
      {steps.map((name, at) => <li key={name} className="brnes-dot" data-state={at === index ? 'current' : at < index ? 'done' : 'todo'} title={STEP_TITLES[name]} />)}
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

async function heardFrom(picked: PickedAgent, refresh: () => Promise<unknown>): Promise<boolean> {
  for (let left = HEARD_TRIES; left > 0; left -= 1) {
    if (pickedConnected(picked, connectData(await refresh()))) return true
    if (left > 1) await new Promise((resolve) => { setTimeout(resolve, HEARD_WAIT_MS) })
  }
  return false
}

export function SetupWizard({ changes, sendAtHide, close }: { changes: number, sendAtHide: (name: string, args: Record<string, unknown>) => void, close: () => void }) {
  const [step, setStep] = useState<StepName>('welcome')
  const [picked, setPicked] = useState<PickedAgent | undefined>(undefined)
  const [first, setFirst] = useState(true)
  const [unheard, setUnheard] = useState(false)
  const [picks, setPicks] = useState<ReadonlySet<StarterId>>(new Set())
  const call = useCall()
  const { skip, refused } = useFirstRunRecord(step, sendAtHide, close)

  const { data: connected, refresh: readApps } = useMainQuery('connectApps', changes)
  const widgets = useMainQuery('widgets', changes)
  const refresh = useCallback(() => { void readApps() }, [readApps])
  usePoll(step === 'pick' || step === 'connect' || step === 'ask', refresh)
  const now = useClock(1_000)
  const data = connectData(connected)
  const installed = WidgetsSchema.safeParse(widgets.data).data?.widgets.map((item) => item.slug) ?? []

  const pickAgent = (agent: PickedAgent): void => {
    setFirst(!otherConnected(agent, data))
    setUnheard(false)
    setPicked(agent)
    setStep('connect')
  }
  const toggle = (id: StarterId): void => { setPicks((old) => new Set(STARTER_WIDGETS.map((widget) => widget.id).filter((item) => old.has(item) !== (item === id)))) }
  const steps = STEPS.filter((name) => first || name !== 'widgets')
  const back = (): void => { setStep(steps[Math.max(0, steps.indexOf(step) - 1)] ?? 'welcome') }

  let body
  if (step === 'welcome') body = <WelcomeStep onNext={() => { void call('usageNotice', { did: 'read' }); setStep('pick') }} />
  else if (step === 'pick' || picked === undefined) body = <PickStep apps={data.apps} custom={data.custom} onPick={pickAgent} refresh={refresh} onLater={() => { void skip() }} />
  else if (step === 'connect') {
    body = <ConnectStep key={`${picked.kind}:${picked.id ?? ''}`} picked={picked} data={data} now={now} refresh={refresh} heard={() => heardFrom(picked, readApps)}
      onKept={(id) => { setPicked({ kind: 'custom', id }) }} onNext={(silent) => { setUnheard(silent); setStep(first ? 'widgets' : 'ask') }} onRepick={() => { setStep('pick') }} />
  } else if (step === 'widgets') body = <WidgetsStep picks={picks} onToggle={toggle} onNext={() => { setStep('ask') }} />
  else if (step === 'ask') {
    const app = pickedApp(picked, data)
    const connected = pickedConnected(picked, data)
    body = <AskStep name={pickedName(picked, data)} picks={picks} unheard={unheard && !connected} hint={app?.noCall ?? ''} tip={app?.noRestart === true && !connected ? app.noCall : undefined} closed={app?.open === false} onNext={() => { setStep('done') }} />
  } else body = <DoneStep widgets={STARTER_WIDGETS.filter((widget) => picks.has(widget.id) && installed.includes(widget.id)).map(({ id, name }) => ({ slug: id, name }))} onFinish={close} />

  return (
    <div className="brnes-page" data-brne="setup" data-step={step}>
      <header className="brnes-head">
        <span className="brnes-brand"><DoseMark className="size-5" /><strong className="font-brand">berberine</strong><span className="brnes-brand-sub">Setup</span></span>
        <StepDots step={step} steps={steps} />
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
