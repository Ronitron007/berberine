/**
 * The core of the widget page (`agent_library.main_split`): the part that no agent changes.
 * URL: dsh-app://w-<slug>.widget/widget/?slug=<slug> for the shared shell, and /widget/<slug>/?slug=<slug> for the
 * page of a slug (`agent_library.serving`). Electron main serves the page from disk and forwards each
 * /api/widgets/<slug>/ request to the host with the host cookie. With `&page=failed`, the shared shell shows the notice
 * that the page of the widget failed.
 * Flow: GET program, check the catalog, give the child the props of `<Renderer.Root>` with the
 * toolProvider (POST /call), read the stream, run the queries again on `data`, load the program
 * again on `program`. All requests and the stream go through `channel.ts`. A page with `openGate`, the panel of main,
 * reads data only while `document.visibilityState` is visible (`main_widget.refresh.open`): it mounts the child at its
 * first show, drops each frame while hidden, and runs its queries one time at each show.
 * The core imports no component library: the child brings its own (`agent_library.rules`).
 * @module @berberine/widget-kit
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import { ACTION_STEPS, Renderer, useRendererQuery, useTriggerAction, type OpenUIError, type RendererProps } from '@openuidev/react-lang'
import { CallProvider } from './call.tsx'
import { NoAnswerError, openChannel, type StreamState, type WidgetChannel } from './channel.ts'

/** The page channel, for a page of the shell that calls a widget with no program, such as the setup page of main. */
export { openChannel, type StreamHandlers, type WidgetChannel } from './channel.ts'

/** How a component runs an action with its own arguments (`reuse.call`), and reads the tools of the page (S1). */
export { CallProvider, useCall, useToolProvider, type CallAction, type CallResult } from './call.tsx'

/** The props of `<Renderer.Root>` that the core makes. The child adds `library` and puts `children` inside. */
export type RootProps = Required<Pick<RendererProps, 'response' | 'toolProvider' | 'queryLoader' | 'onParseResult' | 'onError' | 'onAction'>>

/**
 * The contract between the core and the child. The child renders `<Renderer.Root {...root} library={...}>`
 * with its own library, and puts `children` inside it. `children` holds the content, the refresh bridge,
 * and the program errors. The contract is a type, not a guard.
 */
export interface ChildProps {
  root: RootProps
  children?: ReactNode
}

/** What the page mounts. */
export interface WidgetPage {
  /** The id of the one component set that the child renders. It is the default. A program that names another id is refused. */
  catalog: string
  /** The child: one component that holds `<Renderer.Root>` and a component library. */
  child: ComponentType<ChildProps>
  /**
   * main_widget.refresh.open: true for a page that reads data only while the document is visible. The page mounts the
   * child at its first show, drops each frame while it is hidden, and runs its queries one time at each show. Electron
   * main keeps the panel of main loaded while it is hidden.
   */
  openGate?: boolean
}

/** Whether the document shows now. It follows the hide and the show of the window in Electron. */
function subscribeVisible(change: () => void): () => void {
  document.addEventListener('visibilitychange', change)
  return () => { document.removeEventListener('visibilitychange', change) }
}
const readVisible = (): boolean => document.visibilityState === 'visible'

/** main_widget.refresh.open: true while the document shows. A timer of the page runs only while it is true. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribeVisible, readVisible, () => true)
}

/** A count that a component can follow with {@link useChangeCount}, with no render of the core. */
export interface ChangeCounter {
  get: () => number
  subscribe: (listener: () => void) => () => void
  bump: () => void
}

/** A new count at 0. The core makes one for each page, and bumps it each time that it runs the queries again. */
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

/**
 * Gives the components inside the count `value` for {@link useChangeCount}. The core puts it around each page, so a
 * component reads the count with no outer `<Renderer.Root>` (composable_slot S1).
 */
export function ChangeProvider({ value, children }: { value: ChangeCounter, children: ReactNode }) {
  return <ChangeContext.Provider value={value}>{children}</ChangeContext.Provider>
}

/**
 * main_widget.refresh.prefetch: the number of times that the core ran the queries again for a change frame, a `hello`
 * with a new rev, or a show of an `openGate` page. A component that reads with a call of its own, such as the detail
 * view of a row of main, reads again when it grows.
 */
export function useChangeCount(): number {
  const counter = useContext(ChangeContext)
  return useSyncExternalStore(counter?.subscribe ?? noSubscribe, counter?.get ?? zero, zero)
}
const noSubscribe = (): (() => void) => () => {}
const zero = (): number => 0

/** Diagnostics for the smoke check and for DevTools. The page never reads them. */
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

/** The values of one mounted page, made once in `mountWidget`. */
interface Env {
  dw: ShellDiagnostics
  record: (event: string) => void
  channel: WidgetChannel | undefined
  catalog: string
  Child: ComponentType<ChildProps>
  /** True when Electron main loaded the shared shell after failures of the page of the widget. */
  pageFailed: boolean
  /** See {@link WidgetPage.openGate}. */
  openGate: boolean
}

/** Lives inside Renderer.Root to reach the OpenUI context. `refreshRef` runs each query again. */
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

/** OpenUI dims the content to 0.7 while a query loads. Each change runs the queries again, so the page flickered. */
const NO_FADE = { opacity: 1 }

function Core({ env }: { env: Env }) {
  const { dw, record, channel, catalog: shellCatalog, Child, pageFailed, openGate } = env
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [programErrors, setProgramErrors] = useState<OpenUIError[]>([])
  const queryIdsRef = useRef<string[]>([])
  const refreshRef = useRef<() => void>(() => {})

  // The highest program rev applied. An answer with a lower rev arrived late; the page drops it.
  const programRevRef = useRef(-1)
  // main_widget.panel: true after the first `hello` of the stream, which tells that the Host is ready.
  const helloRef = useRef(false)
  // main_widget.panel: true while the page waits for the Host: the program got no answer before the first `hello`.
  const waitingRef = useRef(false)
  const changes = useMemo(changeCounter, [])
  // main_widget.refresh.open: a page with openGate mounts its child, and so runs its queries, at its first show.
  const visible = usePageVisible()
  const [shown, setShown] = useState(!openGate || readVisible())
  // A program frame that came while the page was hidden: the page loads the program at the next show.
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
      // main_widget.panel: the panel loads its page from disk, also before the Host is ready. A load that started before
      // the first `hello` and got no answer (NoAnswerError) keeps the loading state. When the `hello` came during the
      // load, the Host is ready now, so the page loads again at once. Else the first `hello` loads the program again.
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

  // The stream: `data` runs the queries again, `program` loads the program again, `removed` ends the page.
  // On each `hello` after the first, the page catches up with the revisions it missed while the stream was down.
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
          // A page that loaded before the Host was ready has no program yet (main_widget.panel).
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

  // main_widget.refresh.open: at each show, the page reads its queries one time. The first show mounts the child, and
  // the mount runs them.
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

/** Mount the widget page in `#root`: read the slug, open the channel, and render the core around `page.child`. */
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
  createRoot(root).render(
    <CallProvider tools={channel?.tools ?? null}>
      <Core env={{ dw, record, channel, catalog: page.catalog, Child: page.child, pageFailed: query.get('page') === 'failed', openGate: page.openGate === true }} />
    </CallProvider>,
  )
}
