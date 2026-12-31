import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import { ACTION_STEPS, Renderer, useRendererQuery, useTriggerAction, type OpenUIError, type RendererProps } from '@openuidev/react-lang'
import { CallProvider } from './call.tsx'
import { NoAnswerError, openChannel, type StreamState, type WidgetChannel } from './channel.ts'

export { openChannel, type StreamHandlers, type WidgetChannel } from './channel.ts'

export { CallProvider, useCall, useToolProvider, type CallAction, type CallResult } from './call.tsx'

export type RootProps = Required<Pick<RendererProps, 'response' | 'toolProvider' | 'queryLoader' | 'onParseResult' | 'onError' | 'onAction'>>

export interface ChildProps {
  root: RootProps
  children?: ReactNode
}

export interface WidgetPage {
  catalog: string
  child: ComponentType<ChildProps>
  openGate?: boolean
}

function subscribeVisible(change: () => void): () => void {
  document.addEventListener('visibilitychange', change)
  return () => { document.removeEventListener('visibilitychange', change) }
}
const readVisible = (): boolean => document.visibilityState === 'visible'

export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribeVisible, readVisible, () => true)
}

export interface ChangeCounter {
  get: () => number
  subscribe: (listener: () => void) => () => void
  bump: () => void
}

export function changeCounter(): ChangeCounter {
  let count = 0
  const listeners = new Set<() => void>()
  return {
    get: () => count,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    bump: () => { count++; for (const listener of listeners) listener() },
  }
}

const ChangeContext = createContext<ChangeCounter | undefined>(undefined)

export function ChangeProvider({ value, children }: { value: ChangeCounter, children: ReactNode }) {
  return <ChangeContext.Provider value={value}>{children}</ChangeContext.Provider>
}

export function useChangeCount(): number {
  const counter = useContext(ChangeContext)
  return useSyncExternalStore(counter?.subscribe ?? noSubscribe, counter?.get ?? zero, zero)
}
const noSubscribe = (): (() => void) => () => {}
const zero = (): number => 0

interface ShellDiagnostics {
  catalog: string
  state: 'boot' | 'loading' | 'ready' | 'empty' | 'error' | 'removed'
  stream: StreamState
  streamOpens: number
  refreshes: number
  programLoads: number
  events: string[]
  errors: string[]
}

declare global {
  interface Window { __dw?: ShellDiagnostics }
}

interface Env {
  dw: ShellDiagnostics
  record: (event: string) => void
  channel: WidgetChannel | undefined
  catalog: string
  Child: ComponentType<ChildProps>
  pageFailed: boolean
  openGate: boolean
}

function RefreshBridge({ dw, queryIdsRef, refreshRef }: {
  dw: ShellDiagnostics
  queryIdsRef: RefObject<string[]>
  refreshRef: RefObject<() => void>
}) {
  const trigger = useTriggerAction()
  const query = useRendererQuery()
  useEffect(() => {
    refreshRef.current = () => {
      const ids = queryIdsRef.current
      if (ids.length === 0) return
      dw.refreshes++
      void trigger('', undefined, { steps: ids.map((statementId) => ({ type: ACTION_STEPS.Run, refType: 'query' as const, statementId })) })
    }
  }, [dw, trigger, queryIdsRef, refreshRef])
  useEffect(() => { if (!query.isLoading) dw.state = 'ready' }, [dw, query.isLoading])
  if (query.errors.length === 0) return null
  return (
    <div className="brne-state brne-state--error" role="alert" data-brne="query-error">
      <strong>Could not load data</strong>
      <span>{query.errors.map((error) => error.message).join(', ')}</span>
      <button className="text-xs underline" onClick={() => { query.retry() }} disabled={query.isRetrying}>
        {query.isRetrying ? 'Retrying...' : 'Retry'}
      </button>
    </div>
  )
}

function StateView({ kind, title, detail, onRetry }: { kind: 'error' | 'empty' | 'removed', title: string, detail?: string, onRetry?: () => void }) {
  return (
    <div className={`brne-state brne-state--${kind}`} role={kind === 'error' ? 'alert' : undefined} data-brne={`state-${kind}`}>
      <strong>{title}</strong>
      {detail === undefined ? null : <span>{detail}</span>}
      {onRetry === undefined ? null : <button className="text-xs underline" onClick={onRetry}>Retry</button>}
    </div>
  )
}

type Load =
  | { status: 'loading' }
  | { status: 'error', title: string, detail: string, retry: boolean }
  | { status: 'empty' }
  | { status: 'removed' }
  | { status: 'ready', text: string }

const NO_FADE = { opacity: 1 }

function Core({ env }: { env: Env }) {
  const { dw, record, channel, catalog: shellCatalog, Child, pageFailed, openGate } = env
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [programErrors, setProgramErrors] = useState<OpenUIError[]>([])
  const queryIdsRef = useRef<string[]>([])
  const refreshRef = useRef<() => void>(() => {})

  const programRevRef = useRef(-1)
  const helloRef = useRef(false)
  const waitingRef = useRef(false)
  const changes = useMemo(changeCounter, [])
  const visible = usePageVisible()
  const [shown, setShown] = useState(!openGate || readVisible())
  const programDroppedRef = useRef(false)
  const hidden = useCallback((frame: string): boolean => {
    if (!openGate || readVisible()) return false
    record(`drop:${frame}`)
    return true
  }, [openGate, record])
  const refresh = useCallback(() => {
    changes.bump()
    refreshRef.current()
  }, [changes])

  const loadProgram = useCallback(async () => {
    if (channel === undefined) {
      dw.state = 'error'
      setLoad({ status: 'error', title: 'No widget slug', detail: 'The URL has no ?slug=.', retry: false })
      return
    }
    setLoad((current) => (current.status === 'loading' || current.status === 'error' ? { status: 'loading' } : current))
    const hostSeen = helloRef.current
    try {
      const answer = await channel.program()
      dw.programLoads++
      if (answer.rev < programRevRef.current) { record(`program-stale:${String(answer.rev)}`); return }
      programRevRef.current = answer.rev
      const catalog = answer.catalog ?? shellCatalog
      if (catalog !== shellCatalog) {
        dw.state = 'error'
        setLoad({ status: 'error', title: 'Unsupported component set', detail: `The widget needs "${catalog}". This shell has ${shellCatalog}.`, retry: false })
        return
      }
      if (answer.text.trim() === '') {
        dw.state = 'empty'
        setLoad({ status: 'empty' })
        return
      }
      setLoad((current) => (current.status === 'removed' ? current : { status: 'ready', text: answer.text }))
    } catch (error) {
      if (error instanceof NoAnswerError && !hostSeen) {
        record('program-wait')
        if (helloRef.current) void loadProgram()
        else waitingRef.current = true
        return
      }
      dw.state = 'error'
      dw.errors.push(`program: ${error instanceof Error ? error.message : String(error)}`)
      setLoad((current) => (current.status === 'removed' ? current
        : { status: 'error', title: 'Could not load the widget', detail: error instanceof Error ? error.message : String(error), retry: true }))
    }
  }, [dw, record, channel, shellCatalog])

  useEffect(() => { void loadProgram() }, [loadProgram])

  useEffect(() => {
    if (channel === undefined) return
    let seen: { rev: number, programRev: number } | undefined
    return channel.subscribe({
      state(state, event) {
        dw.stream = state
        if (event === 'open') dw.streamOpens++
        record(event)
      },
      hello(rev, programRev) {
        record('hello')
        const previous = seen
        seen = { rev, programRev }
        if (previous === undefined) {
          helloRef.current = true
          if (waitingRef.current) { waitingRef.current = false; void loadProgram() }
          return
        }
        if (previous.programRev !== programRev) {
          if (hidden('program')) programDroppedRef.current = true
          else void loadProgram()
        } else if (previous.rev !== rev && !hidden('data')) refresh()
      },
      data(rev) {
        record('data')
        if (seen !== undefined && rev !== undefined) seen.rev = rev
        if (!hidden('data')) refresh()
      },
      program(rev) {
        record('program')
        if (seen !== undefined && rev !== undefined) seen.programRev = rev
        if (hidden('program')) programDroppedRef.current = true
        else void loadProgram()
      },
      removed() {
        dw.state = 'removed'
        setLoad({ status: 'removed' })
      },
    })
  }, [dw, record, channel, loadProgram, hidden, refresh])

  const shownRef = useRef(shown)
  useEffect(() => {
    if (!openGate || !visible) return
    record('show')
    if (programDroppedRef.current) {
      programDroppedRef.current = false
      void loadProgram()
    }
    if (!shownRef.current) {
      shownRef.current = true
      setShown(true)
      return
    }
    refresh()
  }, [openGate, visible, record, loadProgram, refresh])

  let body
  if (load.status === 'loading' || (load.status === 'ready' && !shown)) body = <div className="brne-state" aria-busy="true"><div className="brne-skeleton" /><div className="brne-skeleton" /></div>
  else if (load.status === 'error') body = <StateView kind="error" title={load.title} detail={load.detail} {...(load.retry ? { onRetry: () => { void loadProgram() } } : {})} />
  else if (load.status === 'empty') body = <StateView kind="empty" title="This widget is empty" detail="Ask an agent to build it." />
  else if (load.status === 'removed') body = <StateView kind="removed" title="This widget was removed" />
  else {
    const root: RootProps = {
      response: load.text,
      toolProvider: channel?.tools ?? null,
      queryLoader: null,
      onParseResult: (result) => { queryIdsRef.current = (result?.queryStatements ?? []).map((statement) => statement.statementId) },
      onError: (errors) => {
        dw.errors = errors.map((error) => `${error.source}: ${error.code}`)
        setProgramErrors(errors.filter((error) => error.severity !== 'warning' && error.source !== 'query' && error.source !== 'mutation'))
      },
      onAction: (event) => { record(`action:${event.type}`) },
    }
    body = (
      <ChangeProvider value={changes}>
        <Child root={root}>
          <Renderer.Content style={NO_FADE} />
          <RefreshBridge dw={dw} queryIdsRef={queryIdsRef} refreshRef={refreshRef} />
          {programErrors.length === 0 ? null : <StateView kind="error" title="The program has errors" detail={programErrors.map((error) => error.message).join(', ')} />}
        </Child>
      </ChangeProvider>
    )
  }
  return (
    <div className="brne-surface">
      {pageFailed ? <p className="brne-notice" role="status" data-brne="page-failed">The page of this widget failed. This is the default page. Install the widget again to retry.</p> : null}
      {body}
    </div>
  )
}

export function followKeyboard(): () => void {
  const mark = (): void => { document.documentElement.toggleAttribute('data-inactive', !document.hasFocus()) }
  mark()
  window.addEventListener('focus', mark)
  window.addEventListener('blur', mark)
  return () => {
    window.removeEventListener('focus', mark)
    window.removeEventListener('blur', mark)
    document.documentElement.removeAttribute('data-inactive')
  }
}

export function mountWidget(page: WidgetPage): void {
  const dw: ShellDiagnostics = {
    catalog: page.catalog, state: 'boot', stream: 'connecting', streamOpens: 0,
    refreshes: 0, programLoads: 0, events: [], errors: [],
  }
  window.__dw = dw
  const record = (event: string): void => { dw.events.push(event); if (dw.events.length > 200) dw.events.shift() }
  const query = new URLSearchParams(location.search)
  const slug = query.get('slug')
  const channel = slug === null ? undefined : openChannel(slug)
  const root = document.getElementById('root')
  if (root === null) throw new Error('widget shell: the page has no #root')
  followKeyboard()
  createRoot(root).render(
    <CallProvider tools={channel?.tools ?? null}>
      <Core env={{ dw, record, channel, catalog: page.catalog, Child: page.child, pageFailed: query.get('page') === 'failed', openGate: page.openGate === true }} />
    </CallProvider>,
  )
}
