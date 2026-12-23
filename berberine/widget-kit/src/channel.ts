import type { McpClientLike } from '@openuidev/react-lang'

const BACKOFF_MS = 250
const BACKOFF_CAP_MS = 8000

export interface ProgramAnswer {
  rev: number
  text: string
  catalog?: string
}

export type StreamState = 'connecting' | 'open' | 'closed' | 'stopped'

export interface StreamHandlers {
  hello(rev: number, programRev: number): void
  data(rev: number | undefined): void
  program(rev: number | undefined): void
  removed(): void
  state(state: StreamState, event: string): void
}

class FetchError extends Error {
  constructor(message: string, readonly status?: number) { super(message) }
}

export class NoAnswerError extends Error {}

function errorMessage(body: unknown, status: number): string {
  const error = (body as { error?: { message?: unknown } } | null)?.error
  return typeof error?.message === 'string' ? error.message : `HTTP ${String(status)}`
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export interface WidgetChannel {
  program(): Promise<ProgramAnswer>
  readonly tools: McpClientLike
  subscribe(handlers: StreamHandlers): () => void
  readonly sendAtHide: (name: string, args: Record<string, unknown>) => void
}

function postAtHide(url: string, name: string, args: Record<string, unknown>): void {
  void fetch(url, {
    method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: name, args }),
  }).catch(() => undefined) // ignore-error: the page ends, so no one can see the failure
}

export function openChannel(slug: string): WidgetChannel {
  const api = (path: string): string => `/api/widgets/${encodeURIComponent(slug)}${path}`

  async function program(tries = 4, timeoutMs = 5000): Promise<ProgramAnswer> {
    let last: unknown
    for (let attempt = 0; attempt < tries; attempt++) {
      try {
        const response = await fetch(api('/program'), { signal: AbortSignal.timeout(timeoutMs) })
        const body: unknown = await response.json().catch(() => null)
        if (!response.ok) throw new FetchError(errorMessage(body, response.status), response.status)
        return body as ProgramAnswer
      } catch (error) {
        last = error instanceof FetchError ? error : new NoAnswerError(error instanceof Error ? error.message : String(error))
        if (error instanceof FetchError && error.status !== undefined && error.status < 500) break
        await delay(BACKOFF_MS * 2 ** attempt)
      }
    }
    throw last
  }

  const tools: McpClientLike = {
    async callTool({ name, arguments: args }) {
      let response: Response
      try {
        response = await fetch(api('/call'), {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: name, args: args ?? {} }),
        })
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: `the host did not answer: ${error instanceof Error ? error.message : String(error)}` }] }
      }
      const body = await response.json().catch(() => null) as { ok?: boolean, result?: unknown } | null
      if (!response.ok || body?.ok !== true) return { isError: true, content: [{ type: 'text', text: errorMessage(body, response.status) }] }
      return { content: [], structuredContent: body.result }
    },
  }

  function subscribe(handlers: StreamHandlers): () => void {
    let source: EventSource | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempt = 0
    let stopped = false
    const stop = (): void => { stopped = true; clearTimeout(timer); source?.close() }
    const open = (): void => {
      handlers.state('connecting', 'connect')
      const next = new EventSource(api('/stream'))
      source = next
      next.onopen = () => { attempt = 0; handlers.state('open', 'open') }
      next.onmessage = (event: MessageEvent<string>) => {
        let message: { type?: unknown, rev?: unknown, programRev?: unknown }
        try { message = JSON.parse(event.data) as typeof message } catch { return }
        const rev = typeof message.rev === 'number' ? message.rev : undefined
        if (message.type === 'hello' && rev !== undefined && typeof message.programRev === 'number') handlers.hello(rev, message.programRev)
        else if (message.type === 'data') handlers.data(rev)
        else if (message.type === 'program') handlers.program(rev)
        else if (message.type === 'removed') {
          stop()
          handlers.state('stopped', 'removed')
          handlers.removed()
        }
      }
      next.onerror = () => {
        if (stopped) return
        if (next.readyState !== EventSource.CLOSED) { handlers.state('connecting', 'retry'); return }
        next.close()
        handlers.state('closed', 'closed')
        const wait = Math.min(BACKOFF_MS * 2 ** attempt, BACKOFF_CAP_MS)
        attempt++
        timer = setTimeout(open, wait)
      }
    }
    open()
    return stop
  }

  return { program, tools, subscribe, sendAtHide: (name, args) => { postAtHide(api('/call'), name, args) } }
}
