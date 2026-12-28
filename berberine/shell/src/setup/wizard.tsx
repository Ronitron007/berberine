import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { useCall } from '@berberine/widget-kit'
import { useClock, usePoll } from '../main-widget/connect.tsx'
import { DoseMark } from '../main-widget/dose-mark.tsx'
import { ConnectAppSchema, CustomAgentsPartSchema } from '../main-widget/schema.ts'
import { CallError } from '../main-widget/settings.tsx'
import { AskStep, TeachStep, type MessageCopy, type WidgetList } from './ask-steps.tsx'
import { ConnectStep } from './connect-step.tsx'
import { pickedApp, pickedConnected, pickedName, savePlace, type ConnectData, type PickedAgent } from './picked.ts'
import { requestText } from './request.ts'
import { DoneStep, PickStep, WelcomeStep } from './steps.tsx'
import { isStarter, teachWidgets } from './teach-widgets.ts'

export const STEPS = ['welcome', 'pick', 'connect', 'widgets', 'ask', 'done'] as const
export type StepName = typeof STEPS[number]

const STEP_TITLES: Record<StepName, string> = { welcome: 'Welcome', pick: 'Choose your chat app', connect: 'Connect', widgets: 'Teach your agent', ask: 'Ask your chat app', done: 'Done' }

const HEARD_TRIES = 4
const HEARD_WAIT_MS = 1_000
const LIST_WAIT_MS = 8_000

function useMainQuery(name: string, changes: number): { data: unknown, failed: boolean, refresh: () => Promise<unknown>, startOver: () => void } {
  const call = useCall()
  const [data, setData] = useState<unknown>(null)
  const [failed, setFailed] = useState(false)
  const sent = useRef(0)
  const shown = useRef(0)
  const refresh = useCallback(async () => {
    sent.current += 1
    const ticket = sent.current
    const answer = await call(name, {})
    if (ticket > shown.current) {
      shown.current = ticket
      setFailed(!answer.ok)
      if (answer.ok) setData(answer.result)
    }
    return answer.ok ? answer.result : undefined
  }, [call, name])
  useEffect(() => { void refresh() }, [refresh, changes])
  const startOver = useCallback(() => {
    shown.current = sent.current
    setData(null)
    setFailed(false)
    void refresh()
  }, [refresh])
  return { data, failed, refresh, startOver }
}

function connectData(answer: unknown): ConnectData {
  const { apps, custom } = (answer ?? {}) as { apps?: unknown, custom?: unknown }
  const parsedApps = z.array(ConnectAppSchema).safeParse(apps)
  const parsedCustom = CustomAgentsPartSchema.safeParse(custom)
  return { apps: parsedApps.success ? parsedApps.data : undefined, custom: parsedCustom.success ? parsedCustom.data : undefined, base: { apps, custom } }
}

function useLate(waiting: boolean, afterMs: number): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    setLate(false)
    if (!waiting) return
    const timer = setTimeout(() => { setLate(true) }, afterMs)
    return () => { clearTimeout(timer) }
  }, [waiting, afterMs])
  return late
}

const NONE_UNPICKED: ReadonlySet<string> = new Set()
const pickKey = ({ kind, id }: PickedAgent): string => `${kind}:${id ?? ''}`

function widgetList(data: unknown): WidgetList {
  if (data === null) return { state: 'loading' }
  const widgets = teachWidgets(data)
  return widgets === undefined ? { state: 'failed' } : { state: 'ready', widgets }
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
  const finished = useRef(false)
  const saving = useRef<Promise<boolean> | undefined>(undefined)
  const shown = useRef(step)
  useEffect(() => { shown.current = step }, [step])

  const saveDone = useCallback((): Promise<boolean> => {
    saving.current ??= call('finishFirstRun', { status: 'done', step: 'done' }).then((answer) => {
      if (!answer.ok) saving.current = undefined
      setRefused(answer.ok ? undefined : answer.message)
      return answer.ok
    })
    return saving.current
  }, [call])

  useEffect(() => {
    if (step !== 'done' || (ended.current && !finished.current)) return
    ended.current = true
    finished.current = true
    void saveDone()
  }, [step, saveDone])

  useEffect(() => {
    const hide = (): void => {
      if (ended.current) return
      ended.current = true
      sendAtHide('finishFirstRun', { status: 'skipped', step: shown.current })
    }
    window.addEventListener('pagehide', hide)
    return () => { window.removeEventListener('pagehide', hide) }
  }, [sendAtHide])

  async function end(): Promise<void> {
    if (finished.current) {
      if (await saveDone()) close()
      return
    }
    setRefused(undefined)
    ended.current = true
    const answer = await call('finishFirstRun', { status: 'skipped', step })
    if (answer.ok) close()
    else {
      ended.current = false
      setRefused(answer.message)
    }
  }
  return { end, refused }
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
  const [unheard, setUnheard] = useState(false)
  const [unpickedBy, setUnpickedBy] = useState<ReadonlyMap<string, ReadonlySet<string>>>(new Map())
  const [copies, setCopies] = useState<ReadonlyMap<string, MessageCopy>>(new Map())
  const call = useCall()
  const { end, refused } = useFirstRunRecord(step, sendAtHide, close)

  const { data: connected, refresh: readApps } = useMainQuery('connectApps', changes)
  const widgetsQuery = useMainQuery('widgets', changes)
  const { refresh: readWidgets, startOver: readNewList } = widgetsQuery
  const refresh = useCallback(() => { void readApps() }, [readApps])
  const readList = useCallback(() => { void readWidgets() }, [readWidgets])
  usePoll(step === 'pick' || step === 'connect' || step === 'ask' || step === 'done', refresh)
  const teaching = step === 'widgets' || step === 'ask'
  const read = widgetList(widgetsQuery.data)
  const late = useLate(teaching && read.state === 'loading', LIST_WAIT_MS)
  const list: WidgetList = late && read.state === 'loading' ? { state: 'failed' } : read
  usePoll(teaching && (widgetsQuery.failed || list.state === 'failed'), readList)
  const now = useClock(1_000)
  const data = connectData(connected)
  const app = picked === undefined ? '' : pickKey(picked)
  const unpicked = unpickedBy.get(app) ?? NONE_UNPICKED
  const picks = list.state === 'ready' ? list.widgets.filter((widget) => !unpicked.has(widget.slug)) : []

  const pickAgent = (agent: PickedAgent): void => {
    setUnheard(false)
    setPicked(agent)
    setStep('connect')
  }
  const toggle = (slug: string): void => {
    setUnpickedBy((all) => {
      const old = all.get(app) ?? NONE_UNPICKED
      return new Map(all).set(app, old.has(slug) ? new Set([...old].filter((item) => item !== slug)) : new Set([...old, slug]))
    })
  }
  const go = (next: StepName): void => {
    if (next === 'widgets') readNewList()
    setStep(next)
  }
  const back = (): void => { go(STEPS[Math.max(0, STEPS.indexOf(step) - 1)] ?? 'welcome') }

  const name = picked === undefined ? '' : pickedName(picked, data)
  const heard = picked !== undefined && pickedConnected(picked, data)
  const text = picked === undefined ? '' : requestText(savePlace(picked, data), picks)

  const keepCopy = (copy: MessageCopy): void => { setCopies((all) => new Map(all).set(app, copy)) }

  let body
  if (step === 'welcome') body = <WelcomeStep onNext={() => { void call('usageNotice', { did: 'read' }); setStep('pick') }} />
  else if (step === 'pick' || picked === undefined) body = <PickStep apps={data.apps} custom={data.custom} onPick={pickAgent} refresh={refresh} onLater={() => { void end() }} />
  else if (step === 'connect') {
    body = <ConnectStep key={app} picked={picked} data={data} now={now} refresh={refresh} heard={() => heardFrom(picked, readApps)}
      onKept={(id) => { setPicked({ kind: 'custom', id }) }} onNext={(silent) => { setUnheard(silent); go('widgets') }} onRepick={() => { setStep('pick') }} />
  } else if (step === 'widgets') body = <TeachStep name={name} list={list} picks={picks} unpicked={unpicked} onToggle={toggle} onNext={() => { setStep('ask') }} />
  else if (step === 'ask') {
    const row = pickedApp(picked, data)
    body = <AskStep name={name} text={text} copy={copies.get(app)} onCopy={keepCopy}
      unlisted={list.state !== 'ready'} unheard={unheard && !heard} hint={row?.noCall ?? ''} tip={row?.noRestart === true && !heard ? row.noCall : undefined} closed={row?.open === false} onNext={() => { setStep('done') }} />
  } else body = <DoneStep name={name} connected={heard} text={text} onCopy={keepCopy} widgets={picks.filter((widget) => isStarter(widget.slug))} onFinish={() => { void end() }} />

  return (
    <div className="brnes-page" data-brne="setup" data-step={step}>
      <header className="brnes-head">
        <span className="brnes-brand"><DoseMark className="size-5" /><strong className="font-brand">berberine</strong><span className="brnes-brand-sub">Setup</span></span>
        <StepDots step={step} />
      </header>
      <main className="brnes-card">{body}</main>
      <footer className="brnes-foot">
        <Button variant="ghost" size="sm" onClick={back} disabled={step === 'welcome'} data-brne="setup-back"><ArrowLeft />Back</Button>
        <CallError message={refused} />
        {step === 'done' ? null : <Button variant="ghost" size="sm" onClick={() => { void end() }} data-brne="setup-skip">Skip setup</Button>}
      </footer>
    </div>
  )
}
